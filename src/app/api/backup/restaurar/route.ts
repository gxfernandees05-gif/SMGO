import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { criarClienteServidor, criarClienteAdmin } from '@/lib/supabase/server';
import { ehZip, lerZip } from '@/lib/backup/zip';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Restauração (merge) de um backup. Aceita o ZIP completo (dados.json + anexos)
 * ou um JSON puro. Faz UPSERT por id nas tabelas, na ordem de dependência, e
 * reenvia os anexos ao Storage. Somente admin. Não apaga dados atuais.
 *
 * Não restaura: submission_answers (derivada por trigger), notificacoes e os
 * logs append-only historico/auditoria.
 */
const RESTORE_TABELAS = [
  'secretarias',
  'departamentos',
  'bairros',
  'empresas',
  'profiles',
  'permissoes',
  'role_permissoes',
  'usuario_permissoes',
  'forms',
  'form_versions',
  'form_sections',
  'form_fields',
  'form_field_options',
  'coletas',
  'projetos',
  'projeto_eventos',
  'submissions',
  'arquivos',
  'comentarios',
  'links_publicos',
  'configuracoes',
];

const LOTE = 500;

type ClienteDinamico = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function POST(req: NextRequest) {
  await exigirAdmin();

  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length === 0) {
    return NextResponse.json({ erro: 'Arquivo vazio.' }, { status: 400 });
  }

  // ZIP (backup completo) ou JSON puro.
  let backup: { tabelas?: Record<string, unknown[]> };
  const anexos = new Map<string, Uint8Array>();
  try {
    if (ehZip(buf)) {
      const entradas = lerZip(buf);
      const dadosJson = entradas.get('dados.json');
      if (!dadosJson) throw new Error('ZIP sem dados.json.');
      backup = JSON.parse(new TextDecoder().decode(dadosJson));
      for (const [nome, bytes] of entradas) {
        if (nome.startsWith('anexos/')) anexos.set(nome.slice('anexos/'.length), bytes);
      }
    } else {
      backup = JSON.parse(new TextDecoder().decode(buf));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Arquivo inválido.';
    return NextResponse.json({ erro: `Backup inválido: ${msg}` }, { status: 400 });
  }

  const tabelas = backup?.tabelas;
  if (!tabelas || typeof tabelas !== 'object') {
    return NextResponse.json(
      { erro: 'Backup inválido: estrutura "tabelas" não encontrada.' },
      { status: 400 },
    );
  }

  const adminReal = criarClienteAdmin();
  const admin = adminReal as unknown as ClienteDinamico;

  const resultados: Array<{ tabela: string; registros: number; ok: boolean; erro?: string }> = [];

  for (const t of RESTORE_TABELAS) {
    const linhas = tabelas[t];
    if (!Array.isArray(linhas) || linhas.length === 0) {
      resultados.push({ tabela: t, registros: 0, ok: true });
      continue;
    }

    let erro: string | undefined;
    let gravados = 0;
    for (let i = 0; i < linhas.length; i += LOTE) {
      const lote = linhas.slice(i, i + LOTE);
      const { error } = await admin.from(t).upsert(lote);
      if (error) {
        erro = error.message;
        break;
      }
      gravados += lote.length;
    }
    resultados.push({ tabela: t, registros: gravados, ok: !erro, erro });
  }

  // Reenvia os anexos ao Storage (mime a partir do cadastro de arquivos).
  let anexosRestaurados = 0;
  if (anexos.size > 0) {
    const mimePorPath = new Map<string, string>();
    for (const a of (tabelas.arquivos ?? []) as Array<{ storage_path?: string; mime_type?: string }>) {
      if (a.storage_path) mimePorPath.set(a.storage_path, a.mime_type ?? 'application/octet-stream');
    }
    for (const [path, bytes] of anexos) {
      const { error } = await adminReal.storage.from('anexos').upload(path, bytes, {
        upsert: true,
        contentType: mimePorPath.get(path) ?? 'application/octet-stream',
      });
      if (!error) anexosRestaurados++;
    }
  }

  const totalGravados = resultados.reduce((s, r) => s + r.registros, 0);
  const falhas = resultados.filter((r) => !r.ok);

  const supabase = await criarClienteServidor();
  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'sistema',
    p_descricao: `Restauração de backup: ${totalGravados} registro(s), ${anexosRestaurados} anexo(s)${
      falhas.length ? `, ${falhas.length} tabela(s) com falha` : ''
    }.`,
  });

  return NextResponse.json(
    { ok: falhas.length === 0, totalGravados, anexosRestaurados, resultados },
    { status: 200 },
  );
}
