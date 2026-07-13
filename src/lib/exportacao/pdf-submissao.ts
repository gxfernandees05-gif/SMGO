import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';
import { valorLegivel, valorVazio, type MapasFonte } from '@/lib/formularios/valores';

export type MetadadosSubmissao = {
  formNome: string;
  versao: number;
  protocolo: string;
  status: string;
  projeto?: { codigo: string; nome: string } | null;
  secretariaNome?: string | null;
  faseRotulo?: string | null;
  preenchidoPor?: string | null;
  dataEnvio?: string | null;
};

const AZUL: [number, number, number] = [15, 23, 42];
const CINZA = 120;

/**
 * PDF de uma submissão específica, no formato do formulário: cabeçalho com os
 * metadados e, para cada seção, uma tabela Campo/Resposta com os campos
 * preenchidos. Retorna o binário para download.
 */
export function gerarPdfSubmissao(
  schema: SchemaFormulario,
  dados: ValoresFormulario,
  mapas: MapasFonte,
  meta: MetadadosSubmissao,
): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const largura = doc.internal.pageSize.getWidth();
  const margem = 40;

  // Cabeçalho institucional
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, largura, 54, 'F');
  doc.setTextColor(255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('SMGO', margem, 26);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Secretaria Municipal de Grandes Obras', margem, 40);

  // Título do formulário
  doc.setTextColor(0);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(meta.formNome, margem, 78);

  // Metadados
  const linhasMeta = [
    `Protocolo: ${meta.protocolo}`,
    meta.projeto ? `Projeto: ${meta.projeto.codigo} — ${meta.projeto.nome}` : null,
    meta.secretariaNome ? `Secretaria: ${meta.secretariaNome}` : null,
    meta.faseRotulo ? `Fase: ${meta.faseRotulo}` : null,
    `Situação: ${meta.status}`,
    meta.preenchidoPor ? `Preenchido por: ${meta.preenchidoPor}` : null,
    meta.dataEnvio ? `Enviado em: ${meta.dataEnvio}` : null,
    `Versão do formulário: ${meta.versao}`,
  ].filter(Boolean) as string[];

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(CINZA);
  let y = 94;
  for (const linha of linhasMeta) {
    doc.text(linha, margem, y);
    y += 13;
  }
  doc.setTextColor(0);
  y += 6;

  // Seções
  const secoes = [...schema.secoes].sort((a, b) => a.ordem - b.ordem);

  for (const secao of secoes) {
    const campos = [...secao.campos]
      .sort((a, b) => a.ordem - b.ordem)
      .filter((c) => !valorVazio(dados[c.chave]));

    if (campos.length === 0) continue;

    autoTable(doc, {
      startY: y,
      head: [[secao.titulo.toUpperCase()]],
      body: [],
      theme: 'plain',
      headStyles: { fontSize: 11, fontStyle: 'bold', textColor: AZUL, cellPadding: { top: 6, bottom: 2, left: 0 } },
      margin: { left: margem, right: margem },
    });

    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2,
      body: campos.map((c) => [c.label, valorLegivel(c, dados, mapas)]),
      styles: { fontSize: 9, cellPadding: 4, overflow: 'linebreak', valign: 'top' },
      columnStyles: {
        0: { cellWidth: 170, textColor: CINZA },
        1: { textColor: 20, fontStyle: 'bold' },
      },
      alternateRowStyles: { fillColor: [247, 248, 250] },
      margin: { left: margem, right: margem },
    });

    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // Rodapé com paginação
  const total = doc.getNumberOfPages();
  const altura = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(CINZA);
    doc.text('Documento gerado pelo sistema SMGO', margem, altura - 20);
    doc.text(`Página ${i} de ${total}`, largura - margem, altura - 20, { align: 'right' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}
