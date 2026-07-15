import { jsPDF } from 'jspdf';
import { campoVisivel } from '@/lib/formularios/condicional';
import { chaveTextoLivre, type CampoFormulario, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';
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

const VERMELHO: [number, number, number] = [212, 4, 22];
const TEXTO: [number, number, number] = [28, 28, 30];
const CINZA: [number, number, number] = [110, 110, 115];
const CINZA_CLARO: [number, number, number] = [150, 150, 155];
const LINHA: [number, number, number] = [225, 226, 230];
const BOX: [number, number, number] = [246, 247, 249];

/**
 * PDF de uma submissão no LAYOUT do formulário oficial: cabeçalho institucional,
 * seções numeradas e, para cada campo, o rótulo com a resposta — inclusive as
 * opções de marcação (☑/☐) de radio/checkbox, como no documento em .docx.
 */
export function gerarPdfSubmissao(
  schema: SchemaFormulario,
  dados: ValoresFormulario,
  mapas: MapasFonte,
  meta: MetadadosSubmissao,
): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 42;
  const larguraUtil = W - 2 * M;
  let y = 0;

  const garantir = (altura: number) => {
    if (y + altura > H - 46) {
      doc.addPage();
      y = M;
    }
  };

  // ---- Cabeçalho institucional (só na primeira página) ----
  doc.setFillColor(...VERMELHO);
  doc.rect(0, 0, W, 60, 'F');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('PREFEITURA DE MARICÁ', M, 27);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Secretaria Municipal de Grandes Obras', M, 43);
  doc.setFontSize(8);
  doc.text(`Protocolo ${meta.protocolo}`, W - M, 27, { align: 'right' });

  // ---- Título do formulário ----
  y = 84;
  doc.setTextColor(...TEXTO);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  for (const linha of doc.splitTextToSize(meta.formNome.toUpperCase(), larguraUtil) as string[]) {
    doc.text(linha, M, y);
    y += 17;
  }

  // ---- Metadados ----
  const metaLinhas = [
    meta.projeto ? `Projeto: ${meta.projeto.codigo} — ${meta.projeto.nome}` : null,
    meta.secretariaNome ? `Secretaria: ${meta.secretariaNome}` : null,
    meta.faseRotulo ? `Fase: ${meta.faseRotulo}` : null,
    meta.preenchidoPor ? `Preenchido por: ${meta.preenchidoPor}` : null,
    meta.dataEnvio ? `Enviado em: ${meta.dataEnvio}` : null,
    `Situação: ${meta.status} · Versão ${meta.versao}`,
  ].filter(Boolean) as string[];

  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...CINZA);
  for (const l of metaLinhas) {
    doc.text(l, M, y);
    y += 12;
  }
  y += 8;

  // ---- Helpers de campo ----
  const escreverRotulo = (campo: CampoFormulario) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...CINZA);
    const linhas = doc.splitTextToSize(campo.label, larguraUtil) as string[];
    garantir(linhas.length * 11 + 6);
    for (const l of linhas) {
      doc.text(l, M, y);
      y += 11;
    }
  };

  const escreverValorTexto = (texto: string, box = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...TEXTO);
    const linhas = doc.splitTextToSize(texto || '—', larguraUtil - (box ? 12 : 0)) as string[];
    const altura = linhas.length * 12 + (box ? 12 : 4);
    garantir(altura);
    if (box) {
      doc.setDrawColor(...LINHA);
      doc.setFillColor(...BOX);
      doc.roundedRect(M, y - 8, larguraUtil, linhas.length * 12 + 8, 3, 3, 'FD');
      let yy = y + 3;
      for (const l of linhas) {
        doc.text(l, M + 6, yy);
        yy += 12;
      }
      y += linhas.length * 12 + 8;
    } else {
      for (const l of linhas) {
        doc.text(l, M, y);
        y += 12;
      }
    }
    y += 6;
  };

  // Opções com caixinha marcada/desmarcada (radio/checkbox).
  const escreverOpcoes = (campo: CampoFormulario) => {
    const valor = dados[campo.chave];
    const marcados =
      campo.tipo === 'checkbox'
        ? new Set(Array.isArray(valor) ? (valor as string[]) : [])
        : new Set(typeof valor === 'string' && valor ? [valor] : []);

    const colunas = Math.min(Math.max(campo.config.colunas ?? 2, 1), 3);
    const larguraCol = larguraUtil / colunas;
    const alturaLinha = 15;

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');

    let coluna = 0;
    for (const opcao of campo.opcoes) {
      if (coluna === 0) garantir(alturaLinha);
      const x = M + coluna * larguraCol;
      const marcado = marcados.has(opcao.valor);

      // caixinha
      doc.setDrawColor(...CINZA_CLARO);
      if (marcado) {
        doc.setFillColor(...VERMELHO);
        doc.roundedRect(x, y - 8, 9, 9, 1.5, 1.5, 'FD');
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(1);
        doc.line(x + 2, y - 3.5, x + 3.6, y - 2);
        doc.line(x + 3.6, y - 2, x + 6.8, y - 6);
        doc.setLineWidth(0.2);
      } else {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x, y - 8, 9, 9, 1.5, 1.5, 'FD');
      }

      doc.setTextColor(...(marcado ? TEXTO : CINZA));
      doc.setFont('helvetica', marcado ? 'bold' : 'normal');
      const rot = doc.splitTextToSize(opcao.rotulo, larguraCol - 16)[0] as string;
      doc.text(rot, x + 13, y);

      coluna++;
      if (coluna >= colunas) {
        coluna = 0;
        y += alturaLinha;
      }
    }
    if (coluna !== 0) y += alturaLinha;

    // Complemento de texto livre (opção "Outro").
    const livre = dados[chaveTextoLivre(campo.chave)];
    if (typeof livre === 'string' && livre.trim()) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(...CINZA);
      garantir(12);
      doc.text(`Outro: ${livre.trim()}`, M + 4, y);
      y += 12;
    }
    y += 6;
  };

  // ---- Seções ----
  const secoes = [...schema.secoes].sort((a, b) => a.ordem - b.ordem);
  let numero = 0;

  for (const secao of secoes) {
    const campos = [...secao.campos]
      .sort((a, b) => a.ordem - b.ordem)
      .filter((c) => campoVisivel(c, dados));
    if (campos.length === 0) continue;

    numero++;
    garantir(30);
    y += 6;
    doc.setFillColor(...VERMELHO);
    doc.rect(M, y - 8, 3, 13, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...TEXTO);
    doc.text(`${numero}. ${secao.titulo}`, M + 9, y + 2);
    y += 16;
    doc.setDrawColor(...LINHA);
    doc.line(M, y - 4, W - M, y - 4);
    y += 6;

    for (const campo of campos) {
      const usaOpcoes =
        (campo.tipo === 'radio' || campo.tipo === 'checkbox') && campo.opcoes.length > 0;

      escreverRotulo(campo);

      if (usaOpcoes) {
        escreverOpcoes(campo);
      } else if (campo.tipo === 'texto_longo') {
        escreverValorTexto(valorLegivel(campo, dados, mapas), true);
      } else {
        const val = valorVazio(dados[campo.chave]) ? '—' : valorLegivel(campo, dados, mapas);
        escreverValorTexto(val);
      }
    }

    y += 4;
  }

  // ---- Rodapé ----
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...CINZA_CLARO);
    doc.text('Documento gerado pelo sistema SMGO — Secretaria Municipal de Grandes Obras', M, H - 24);
    doc.text(`Página ${i} de ${total}`, W - M, H - 24, { align: 'right' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}
