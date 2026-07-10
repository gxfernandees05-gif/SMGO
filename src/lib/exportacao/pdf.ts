import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Coluna } from './colunas';

/**
 * Gera um PDF em paisagem com título, subtítulo e tabela.
 *
 * jspdf-autotable v5 é usado como função — `autoTable(doc, opções)` — e não
 * como método do documento. `doc.output('arraybuffer')` devolve o binário.
 */
export function gerarPdf<T>(
  colunas: Coluna<T>[],
  linhas: T[],
  opcoes: { titulo: string; subtitulo?: string },
): Buffer {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(14);
  doc.text(opcoes.titulo, 40, 40);

  if (opcoes.subtitulo) {
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(opcoes.subtitulo, 40, 56);
    doc.setTextColor(0);
  }

  autoTable(doc, {
    startY: 70,
    head: [colunas.map((c) => c.rotulo)],
    body: linhas.map((linha) => colunas.map((c) => c.acessor(linha))),
    styles: { fontSize: 7, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 245, 247] },
    margin: { top: 70, left: 40, right: 40, bottom: 40 },
  });

  const total = doc.getNumberOfPages();
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Página ${i} de ${total}`, largura - 40, altura - 20, { align: 'right' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}
