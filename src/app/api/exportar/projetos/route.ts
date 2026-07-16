import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { comUsuario } from '@/lib/db';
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
  const perfil = await exigirAdmin();

  const params = req.nextUrl.searchParams;
  const formato = (params.get('formato') ?? 'csv') as Formato;
  if (!(formato in FORMATOS)) {
    return NextResponse.json({ erro: 'Formato inválido.' }, { status: 400 });
  }

  // Mesmos filtros da tela de Projetos, propagados via querystring.
  // Toda entrada vira parâmetro $n — nada é interpolado na string SQL.
  const where: string[] = [];
  const valores: unknown[] = [];

  // O termo de busca é sanitizado para tirar os curingas do LIKE: sem isso,
  // um `%` no texto viraria coringa e mudaria o resultado da busca.
  const busca = sanitizarTermoBusca(params.get('busca') ?? '');
  if (busca) {
    valores.push(`%${busca}%`);
    where.push(`(codigo ilike $${valores.length} or nome ilike $${valores.length})`);
  }

  const fase = comoFase(params.get('fase'));
  if (fase) {
    valores.push(fase);
    where.push(`fase = $${valores.length}`);
  }

  const risco = comoRisco(params.get('risco'));
  if (risco) {
    valores.push(risco);
    where.push(`risco = $${valores.length}`);
  }

  const prioridade = comoPrioridade(params.get('prioridade'));
  if (prioridade) {
    valores.push(prioridade);
    where.push(`prioridade = $${valores.length}`);
  }

  const situacao = comoCronograma(params.get('situacao'));
  if (situacao) {
    valores.push(situacao);
    where.push(`situacao_cronograma = $${valores.length}`);
  }

  const secretaria = params.get('secretaria');
  if (secretaria) {
    valores.push(secretaria);
    where.push(`secretaria_id = $${valores.length}`);
  }

  const empresa = params.get('empresa');
  if (empresa) {
    valores.push(empresa);
    where.push(`empresa_id = $${valores.length}`);
  }

  const bairro = params.get('bairro');
  if (bairro) {
    valores.push(bairro);
    where.push(`bairro_id = $${valores.length}`);
  }

  // A view expõe `ano` como extract(year from created_at); filtrar pelo range
  // de created_at é equivalente e aproveita índice na coluna original.
  const ano = comoAno(params.get('ano'));
  if (ano) {
    valores.push(ano);
    where.push(
      `created_at >= make_date($${valores.length}, 1, 1) and created_at < make_date($${valores.length} + 1, 1, 1)`,
    );
  }

  if (params.get('estruturante') === 'true') where.push('estruturante = true');
  if (params.get('atrasado') === 'true') where.push('atrasado = true');
  if (params.get('sem_atualizacao') === 'true') where.push('sem_atualizacao = true');

  const sql = `
    select *
    from public.vw_projetos_listagem
    ${where.length ? `where ${where.join(' and ')}` : ''}
    order by codigo asc
    limit ${LIMITE}
  `;

  let linhas: LinhaProjeto[];
  try {
    linhas = await comUsuario(perfil.id, (db) => db.todas<LinhaProjeto>(sql, valores));
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : 'Falha ao consultar os projetos.';
    return NextResponse.json({ erro: mensagem }, { status: 500 });
  }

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

  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('exportacao', 'projetos', null, $1)", [
      `Exportou ${linhas.length} projeto(s) em ${meta.ext.toUpperCase()}.`,
    ]),
  );

  return new NextResponse(paraCorpoResposta(corpo), {
    status: 200,
    headers: {
      'Content-Type': meta.tipo,
      'Content-Disposition': `attachment; filename="${nomeArquivo}"`,
      'Cache-Control': 'no-store',
    },
  });
}
