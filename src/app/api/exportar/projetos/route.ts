import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { criarClienteServidor } from '@/lib/supabase/server';
import { COLUNAS_PROJETOS, type LinhaProjeto } from '@/lib/exportacao/colunas';
import { gerarCsv } from '@/lib/exportacao/csv';
import { gerarExcel } from '@/lib/exportacao/excel';
import { gerarPdf } from '@/lib/exportacao/pdf';
import {
  comoAno,
  comoCronograma,
  comoFase,
  comoPrioridade,
  comoRisco,
  paraCorpoResposta,
  sanitizarTermoBusca,
} from '@/lib/exportacao/filtros';

const FORMATOS = {
  csv: { tipo: 'text/csv; charset=utf-8', ext: 'csv' },
  xlsx: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
  pdf: { tipo: 'application/pdf', ext: 'pdf' },
} as const;

type Formato = keyof typeof FORMATOS;

// Teto defensivo: uma exportação não deve varrer a base inteira sem limite.
const LIMITE = 10000;

export async function GET(req: NextRequest) {
  await exigirAdmin();

  const params = req.nextUrl.searchParams;
  const formato = (params.get('formato') ?? 'csv') as Formato;
  if (!(formato in FORMATOS)) {
    return NextResponse.json({ erro: 'Formato inválido.' }, { status: 400 });
  }

  const supabase = await criarClienteServidor();

  let query = supabase.from('vw_projetos_listagem').select('*').limit(LIMITE);

  // Mesmos filtros da tela de Projetos, propagados via querystring.
  // O termo de busca é sanitizado: sem isso, uma vírgula no texto fecharia a
  // expressão do `.or()` e o usuário injetaria condições próprias.
  const busca = sanitizarTermoBusca(params.get('busca') ?? '');
  if (busca) query = query.or(`codigo.ilike.%${busca}%,nome.ilike.%${busca}%`);

  const fase = comoFase(params.get('fase'));
  if (fase) query = query.eq('fase', fase);

  const risco = comoRisco(params.get('risco'));
  if (risco) query = query.eq('risco', risco);

  const prioridade = comoPrioridade(params.get('prioridade'));
  if (prioridade) query = query.eq('prioridade', prioridade);

  const situacao = comoCronograma(params.get('situacao'));
  if (situacao) query = query.eq('situacao_cronograma', situacao);

  const secretaria = params.get('secretaria');
  if (secretaria) query = query.eq('secretaria_id', secretaria);

  const empresa = params.get('empresa');
  if (empresa) query = query.eq('empresa_id', empresa);

  const bairro = params.get('bairro');
  if (bairro) query = query.eq('bairro_id', bairro);

  const ano = comoAno(params.get('ano'));
  if (ano) query = query.eq('ano', ano);

  if (params.get('estruturante') === 'true') query = query.eq('estruturante', true);
  if (params.get('atrasado') === 'true') query = query.eq('atrasado', true);
  if (params.get('sem_atualizacao') === 'true') query = query.eq('sem_atualizacao', true);

  query = query.order('codigo', { ascending: true });

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 });
  }

  const linhas = (data ?? []) as LinhaProjeto[];
  const meta = FORMATOS[formato];
  const dataArquivo = new Date().toISOString().slice(0, 10);
  const nomeArquivo = `projetos-${dataArquivo}.${meta.ext}`;

  let corpo: string | Uint8Array;
  if (formato === 'csv') {
    corpo = gerarCsv(COLUNAS_PROJETOS, linhas);
  } else if (formato === 'xlsx') {
    corpo = await gerarExcel(COLUNAS_PROJETOS, linhas, { aba: 'Projetos' });
  } else {
    corpo = gerarPdf(COLUNAS_PROJETOS, linhas, {
      titulo: 'Projetos — SMGO',
      subtitulo: `${linhas.length} registro(s) · gerado em ${dataArquivo}`,
    });
  }

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'exportacao',
    p_entidade: 'projetos',
    p_descricao: `Exportou ${linhas.length} projeto(s) em ${meta.ext.toUpperCase()}.`,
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
