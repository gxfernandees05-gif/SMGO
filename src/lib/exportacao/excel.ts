import ExcelJS from 'exceljs';
import type { Coluna } from './colunas';

/**
 * Gera uma planilha XLSX. Retorna Buffer pronto para a resposta HTTP.
 * `writeBuffer()` no Node devolve um ArrayBuffer-like; envolvemos em Buffer
 * para casar com o corpo esperado pelo Route Handler.
 */
export async function gerarExcel<T>(
  colunas: Coluna<T>[],
  linhas: T[],
  opcoes: { aba: string },
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SMGO';
  workbook.created = new Date();

  const planilha = workbook.addWorksheet(opcoes.aba);

  planilha.columns = colunas.map((c) => ({
    header: c.rotulo,
    key: c.chave,
    width: Math.max(12, Math.min(40, c.rotulo.length + 6)),
  }));

  const cabecalho = planilha.getRow(1);
  cabecalho.font = { bold: true };
  cabecalho.alignment = { vertical: 'middle' };

  for (const linha of linhas) {
    planilha.addRow(Object.fromEntries(colunas.map((c) => [c.chave, c.acessor(linha)])));
  }

  planilha.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: colunas.length },
  };
  planilha.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
