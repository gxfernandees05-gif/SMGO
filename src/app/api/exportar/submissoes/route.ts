import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { comUsuario } from '@/lib/db';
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
  const perfil = await exigirAdmin();

  const params = req.nextUrl.searchParams;
  const formato = (params.get('formato') ?? 'csv') as Formato;
  if (!(formato in FORMATOS)) {
    return NextResponse.json({ erro: 'Formato inválido.' }, { status: 400 });
  }

  // Filtros dinâmicos: toda entrada vira parâmetro $n — nada é interpolado.
  const where: string[] = [];
  const valores: unknown[] = [];

  // Sanitizado para tirar os curingas do LIKE do termo digitado.
  const busca = sanitizarTermoBusca(params.get('busca') ?? '');
  if (busca) {
    valores.push(`%${busca}%`);
    where.push(`(protocolo ilike $${valores.length} or form_nome ilike $${valores.length})`);
  }

  const status = comoStatusSubmissao(params.get('status'));
  if (status) {
    valores.push(status);
    where.push(`status = $${valores.length}`);
  }

  const form = params.get('form');
  if (form) {
    valores.push(form);
    where.push(`form_id = $${valores.length}`);
  }

  const autor = params.get('autor');
  if (autor) {
    valores.push(autor);
    where.push(`created_by = $${valores.length}`);
  }

  const projeto = params.get('projeto');
  if (projeto) {
    valores.push(projeto);
    where.push(`projeto_id = $${valores.length}`);
  }

  const de = comoData(params.get('de'));
  if (de) {
    valores.push(de);
    where.push(`created_at >= $${valores.length}`);
  }

  const ate = comoData(params.get('ate'));
  if (ate) {
    valores.push(ate);
    where.push(`created_at <= $${valores.length}`);
  }

  const sql = `
    select *
    from public.vw_submissoes_listagem
    ${where.length ? `where ${where.join(' and ')}` : ''}
    order by submitted_at desc nulls last, created_at desc
    limit ${LIMITE}
  `;

  let linhas: LinhaSubmissao[];
  try {
    linhas = await comUsuario(perfil.id, (db) => db.todas<LinhaSubmissao>(sql, valores));
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : 'Falha ao consultar as submissões.';
    return NextResponse.json({ erro: mensagem }, { status: 500 });
  }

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

  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('exportacao', 'submissoes', null, $1)", [
      `Exportou ${linhas.length} submissão(ões) em ${meta.ext.toUpperCase()}.`,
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
