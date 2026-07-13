import fs from 'node:fs';
import { gerarPdfSubmissao } from '../../src/lib/exportacao/pdf-submissao';
import type { SchemaFormulario } from '../../src/lib/formularios/tipos';

const schema: SchemaFormulario = {
  form_version_id: 'v1',
  secoes: [
    { id: 's1', ordem: 0, titulo: 'Informações Gerais', descricao: null, campos: [
      { id: 'f1', ordem: 0, chave: 'nome_projeto', label: 'Nome do Projeto', tipo: 'texto', obrigatorio: true, placeholder: null, ajuda: null, config: {}, condicional: null, mapeia_projeto: 'nome', largura: 'full', opcoes: [] },
      { id: 'f2', ordem: 1, chave: 'objetivo_projeto', label: 'Objetivo do Projeto', tipo: 'texto_longo', obrigatorio: false, placeholder: null, ajuda: null, config: {}, condicional: null, mapeia_projeto: null, largura: 'full', opcoes: [] },
      { id: 'f3', ordem: 2, chave: 'bairro', label: 'Bairro', tipo: 'select', obrigatorio: false, placeholder: null, ajuda: null, config: { fonte: 'bairros' }, condicional: null, mapeia_projeto: null, largura: 'half', opcoes: [] },
      { id: 'f4', ordem: 3, chave: 'valor_estimado', label: 'Valor Estimado', tipo: 'moeda', obrigatorio: false, placeholder: null, ajuda: null, config: {}, condicional: null, mapeia_projeto: null, largura: 'half', opcoes: [] },
    ] },
    { id: 's2', ordem: 1, titulo: 'Situação Atual', descricao: null, campos: [
      { id: 'f5', ordem: 0, chave: 'etapa', label: 'Etapa', tipo: 'radio', obrigatorio: false, placeholder: null, ajuda: null, config: {}, condicional: null, mapeia_projeto: null, largura: 'full', opcoes: [{ valor: 'anteprojeto', rotulo: 'Anteprojeto', permite_texto_livre: false }] },
    ] },
  ],
};
const dados = { nome_projeto: 'CEPT Inoã', objetivo_projeto: 'Construir uma nova unidade de CEPT.', bairro: 'b1', valor_estimado: 1250000, etapa: 'anteprojeto' };

const pdf = gerarPdfSubmissao(schema, dados, { bairros: new Map([['b1', 'Centro']]) }, {
  formNome: 'Formulário 01 — Projetos em Planejamento', versao: 1, protocolo: 'SMGO-2026-000042',
  status: 'Aprovado', projeto: { codigo: 'SMGO-00042', nome: 'CEPT Inoã' }, secretariaNome: 'SME — Educação',
  faseRotulo: 'Planejamento', preenchidoPor: 'Maria Souza', dataEnvio: '11/07/2026 14:30',
});

const out = process.env.SCRATCH + '/submissao.pdf';
fs.writeFileSync(out, pdf);
const cab = pdf.subarray(0, 5).toString('latin1');
let f = 0;
const ok = (r: string, c: boolean) => { if (!c) f++; console.log(`  ${c ? 'OK  ' : 'FALHA'} ${r}`); };
ok('é um Buffer', Buffer.isBuffer(pdf));
ok('cabeçalho %PDF-', cab === '%PDF-');
ok('tamanho > 2KB', pdf.length > 2048);
console.log(`  arquivo: ${out} (${(pdf.length/1024).toFixed(1)} KB)`);
console.log(`\n  ${f === 0 ? 'PDF VÁLIDO' : f + ' falha(s)'}\n`);
process.exit(f === 0 ? 0 : 1);
