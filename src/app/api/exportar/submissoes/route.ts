import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { criarClienteServidor } from '@/lib/supabase/server';
import { COLUNAS_SUBMISSOES, type LinhaSubmissao } from '@/lib/exportacao/colunas';
import { gerarCsv } from '@/lib/exportacao/csv';
import { gerarExcel } from '@/lib/exportacao/excel';
import { gerarPdf } from '@/lib/exportacao/pdf';
import {
  comoData,
  comoStatusSubmissao,
  paraCorpoResposta,
  sanitizarTermoBusca,
} from '@/lib/exportacao/filtros';

const FORMATOS = {
  csv: { tipo: 'text/csv; charset=utf-8', ext: 'csv' },
  xlsx: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
  pdf: { tipo: 'application/pdf', ext: 'pdf' },
} as const;

type Formato = keyof typeof FORMATOS;

const LIMITE = 10000;

export async function GET(req: NextRequest) {
  await exigirAdmin();

  const params = req.nextUrl.searchParams;
  const formato = (params.get('formato') ?? 'csv') as Formato;
  if (!(formato in FORMATOS)) {
    return NextResponse.json({ erro: 'Formato inválido.' }, { status: 400 });
  }

  const supabase = await criarClienteServidor();

  let query = supabase.from('vw_submissoes_listagem').select('*').limit(LIMITE);

  // Sanitizado: um termo com vírgula quebraria a expressão do `.or()`.
  const busca = sanitizarTermoBusca(params.get('busca') ?? '');
  if (busca) query = query.or(`protocolo.ilike.%${busca}%,form_nome.ilike.%${busca}%`);

  const status = comoStatusSubmissao(params.get('status'));
  if (status) query = query.eq('status', status);

  const form = params.get('form');
  if (form) query = query.eq('form_id', form);

  const autor = params.get('autor');
  if (autor) query = query.eq('created_by', autor);

  const projeto = params.get('projeto');
  if (projeto) query = query.eq('projeto_id', projeto);

  const de = comoData(params.get('de'));
  if (de) query = query.gte('created_at', de);

  const ate = comoData(params.get('ate'));
  if (ate) query = query.lte('created_at', ate);

  query = query
    .order('submitted_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 });
  }

  const linhas = (data ?? []) as LinhaSubmissao[];
  const meta = FORMATOS[formato];
  const dataArquivo = new Date().toISOString().slice(0, 10);
  const nomeArquivo = `submissoes-${dataArquivo}.${meta.ext}`;

  let corpo: string | Uint8Array;
  if (formato === 'csv') {
    corpo = gerarCsv(COLUNAS_SUBMISSOES, linhas);
  } else if (formato === 'xlsx') {
    corpo = await gerarExcel(COLUNAS_SUBMISSOES, linhas, { aba: 'Submissões' });
  } else {
    corpo = gerarPdf(COLUNAS_SUBMISSOES, linhas, {
      titulo: 'Submissões — SMGO',
      subtitulo: `${linhas.length} registro(s) · gerado em ${dataArquivo}`,
    });
  }

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'exportacao',
    p_entidade: 'submissoes',
    p_descricao: `Exportou ${linhas.length} submissão(ões) em ${meta.ext.toUpperCase()}.`,
  });

  return new NextResponse(paraCorpoResposta(corpo), {
    status: 200,
    headers: {
      'Content-Type': meta.tipo,
      'Content-Disposition': `attachment; filename="${nomeArquivo}"`,
      'Cache-Control': 'no-store',
    },
  });
}
