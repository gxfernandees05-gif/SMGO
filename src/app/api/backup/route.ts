import { NextResponse } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { criarClienteServidor, criarClienteAdmin } from '@/lib/supabase/server';
import { criarZip, type EntradaZip } from '@/lib/backup/zip';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Backup geral: exporta todas as tabelas de dados num único JSON, feito pela
 * própria aplicação (cliente admin, ignora RLS para copiar tudo). Somente admin.
 *
 * Ordem pensada para restauração (referências antes das dependentes).
 */
const TABELAS = [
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
  'submission_answers',
  'arquivos',
  'comentarios',
  'links_publicos',
  'notificacoes',
  'configuracoes',
  'historico',
  'auditoria',
];

const TAM_PAGINA = 1000;
const LIMITE_POR_TABELA = 200_000;

type ClienteDinamico = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function dumpTabela(db: ClienteDinamico, tabela: string): Promise<unknown[]> {
  const linhas: unknown[] = [];
  for (let inicio = 0; ; inicio += TAM_PAGINA) {
    const { data, error } = await db.from(tabela).select('*').range(inicio, inicio + TAM_PAGINA - 1);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    if (!data || data.length === 0) break;
    linhas.push(...data);
    if (data.length < TAM_PAGINA || linhas.length >= LIMITE_POR_TABELA) break;
  }
  return linhas;
}

export async function GET() {
  await exigirAdmin();

  const adminReal = criarClienteAdmin();
  const admin = adminReal as unknown as ClienteDinamico;

  const tabelas: Record<string, unknown[]> = {};
  let totalRegistros = 0;
  try {
    for (const t of TABELAS) {
      const linhas = await dumpTabela(admin, t);
      tabelas[t] = linhas;
      totalRegistros += linhas.length;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Falha ao gerar o backup.';
    return NextResponse.json({ erro: msg }, { status: 500 });
  }

  const geradoEm = new Date().toISOString();

  // Anexos do Storage (bucket `anexos`) — o que torna o backup completo.
  const arquivos = (tabelas.arquivos ?? []) as Array<{ storage_path?: string }>;
  const entradasArquivos: EntradaZip[] = [];
  let anexosIncluidos = 0;
  for (const a of arquivos) {
    const path = a.storage_path;
    if (!path) continue;
    const { data, error } = await adminReal.storage.from('anexos').download(path);
    if (error || !data) continue;
    const bytes = new Uint8Array(await data.arrayBuffer());
    entradasArquivos.push({ nome: `anexos/${path}`, dados: bytes });
    anexosIncluidos++;
  }

  const backup = {
    meta: {
      sistema: 'SMGO — Secretaria Municipal de Grandes Obras',
      formato: 'backup-zip',
      versao: 2,
      gerado_em: geradoEm,
      tabelas: TABELAS.length,
      registros: totalRegistros,
      anexos: anexosIncluidos,
    },
    tabelas,
  };

  const enc = new TextEncoder();
  const zip = criarZip([
    { nome: 'dados.json', dados: enc.encode(JSON.stringify(backup, null, 2)) },
    ...entradasArquivos,
  ]);

  // Auditoria pela sessão do admin (registrar_auditoria exige auth.uid()).
  const supabase = await criarClienteServidor();
  await supabase.rpc('registrar_auditoria', {
    p_acao: 'exportacao',
    p_entidade: 'sistema',
    p_descricao: `Backup completo gerado (${TABELAS.length} tabelas, ${totalRegistros} registros, ${anexosIncluidos} anexo(s)).`,
  });

  const nomeArquivo = `backup-smgo-${geradoEm.slice(0, 10)}.zip`;

  return new NextResponse(Buffer.from(zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${nomeArquivo}"`,
      'Cache-Control': 'no-store',
    },
  });
}
