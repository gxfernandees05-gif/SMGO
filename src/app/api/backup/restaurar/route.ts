import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { criarClienteServidor, criarClienteAdmin } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Restauração (merge) de um backup JSON. Faz UPSERT por id, na ordem de
 * dependência — insere o que falta e atualiza o que existe, sem apagar dados
 * atuais. Somente admin.
 *
 * Não restaura: submission_answers (derivada por trigger a partir de
 * submissions), notificacoes (transitória) e os logs append-only historico/
 * auditoria (têm proteção própria).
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

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: 'Arquivo inválido: não é um JSON.' }, { status: 400 });
  }

  const tabelas = (corpo as { tabelas?: Record<string, unknown[]> })?.tabelas;
  if (!tabelas || typeof tabelas !== 'object') {
    return NextResponse.json(
      { erro: 'Backup inválido: estrutura "tabelas" não encontrada.' },
      { status: 400 },
    );
  }

  const admin = criarClienteAdmin() as unknown as ClienteDinamico;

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

  const totalGravados = resultados.reduce((s, r) => s + r.registros, 0);
  const falhas = resultados.filter((r) => !r.ok);

  const supabase = await criarClienteServidor();
  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'sistema',
    p_descricao: `Restauração de backup: ${totalGravados} registro(s) em ${
      resultados.filter((r) => r.registros > 0).length
    } tabela(s)${falhas.length ? `, ${falhas.length} com falha` : ''}.`,
  });

  return NextResponse.json(
    { ok: falhas.length === 0, totalGravados, resultados },
    { status: 200 },
  );
}
