import type { ViewRow } from '@/types/database.types';
import {
  formatarData,
  formatarDataHora,
  formatarMoeda,
  formatarPercentual,
  rotular,
  rotuloSecretaria,
} from '@/lib/formatadores';

export type LinhaProjeto = ViewRow<'vw_projetos_listagem'>;
export type LinhaSubmissao = ViewRow<'vw_submissoes_listagem'>;

/**
 * Definição de uma coluna exportável. `acessor` devolve SEMPRE uma string já
 * formatada em pt-BR — é a mesma fonte de verdade para CSV, Excel e PDF, para
 * que os três formatos nunca divirjam em conteúdo ou ordem.
 */
export type Coluna<T> = {
  chave: string;
  rotulo: string;
  acessor: (linha: T) => string;
};

/** Texto de célula: nulos e vazios viram travessão, como no restante da UI. */
function texto(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  return String(valor);
}

export const COLUNAS_PROJETOS: Coluna<LinhaProjeto>[] = [
  { chave: 'codigo', rotulo: 'Código', acessor: (p) => texto(p.codigo) },
  { chave: 'nome', rotulo: 'Nome', acessor: (p) => texto(p.nome) },
  { chave: 'fase', rotulo: 'Fase', acessor: (p) => rotular(p.fase) },
  { chave: 'risco', rotulo: 'Risco', acessor: (p) => rotular(p.risco) },
  { chave: 'prioridade', rotulo: 'Prioridade', acessor: (p) => rotular(p.prioridade) },
  {
    chave: 'situacao_cronograma',
    rotulo: 'Cronograma',
    acessor: (p) => rotular(p.situacao_cronograma),
  },
  { chave: 'secretaria_nome', rotulo: 'Secretaria', acessor: (p) => texto(p.secretaria_nome) },
  { chave: 'empresa_nome', rotulo: 'Empresa', acessor: (p) => texto(p.empresa_nome) },
  { chave: 'bairro_nome', rotulo: 'Bairro', acessor: (p) => texto(p.bairro_nome) },
  { chave: 'responsavel_nome', rotulo: 'Responsável', acessor: (p) => texto(p.responsavel_nome) },
  {
    chave: 'percentual_fisico',
    rotulo: 'Execução física',
    acessor: (p) => formatarPercentual(p.percentual_fisico),
  },
  {
    chave: 'percentual_financeiro',
    rotulo: 'Execução financeira',
    acessor: (p) => formatarPercentual(p.percentual_financeiro),
  },
  {
    chave: 'valor_estimado',
    rotulo: 'Valor estimado',
    acessor: (p) => formatarMoeda(p.valor_estimado),
  },
  {
    chave: 'valor_contratado',
    rotulo: 'Valor contratado',
    acessor: (p) => formatarMoeda(p.valor_contratado),
  },
  {
    chave: 'valor_executado',
    rotulo: 'Valor executado',
    acessor: (p) => formatarMoeda(p.valor_executado),
  },
  { chave: 'dias_atraso', rotulo: 'Dias de atraso', acessor: (p) => texto(p.dias_atraso) },
  { chave: 'data_inicio', rotulo: 'Início', acessor: (p) => formatarData(p.data_inicio) },
  {
    chave: 'data_prevista_conclusao',
    rotulo: 'Previsão de conclusão',
    acessor: (p) => formatarData(p.data_prevista_conclusao),
  },
  {
    chave: 'ultima_atualizacao',
    rotulo: 'Última atualização',
    acessor: (p) => formatarData(p.ultima_atualizacao),
  },
];

export const COLUNAS_SUBMISSOES: Coluna<LinhaSubmissao>[] = [
  { chave: 'protocolo', rotulo: 'Protocolo', acessor: (s) => texto(s.protocolo) },
  { chave: 'form_nome', rotulo: 'Formulário', acessor: (s) => texto(s.form_nome) },
  { chave: 'form_versao', rotulo: 'Versão', acessor: (s) => texto(s.form_versao) },
  { chave: 'status', rotulo: 'Situação', acessor: (s) => rotular(s.status) },
  {
    chave: 'percentual_preenchimento',
    rotulo: 'Preenchimento',
    acessor: (s) => formatarPercentual(s.percentual_preenchimento),
  },
  { chave: 'autor_nome', rotulo: 'Autor', acessor: (s) => texto(s.autor_nome) },
  { chave: 'autor_email', rotulo: 'E-mail do autor', acessor: (s) => texto(s.autor_email) },
  { chave: 'projeto_codigo', rotulo: 'Código do projeto', acessor: (s) => texto(s.projeto_codigo) },
  { chave: 'projeto_nome', rotulo: 'Projeto', acessor: (s) => texto(s.projeto_nome) },
  {
    chave: 'secretaria_sigla',
    rotulo: 'Secretaria',
    acessor: (s) => (s.secretaria_sigla ? rotuloSecretaria(s.secretaria_sigla, s.secretaria_nome) : ''),
  },
  {
    chave: 'submitted_at',
    rotulo: 'Enviado em',
    acessor: (s) => formatarDataHora(s.submitted_at),
  },
  { chave: 'created_at', rotulo: 'Criado em', acessor: (s) => formatarDataHora(s.created_at) },
  { chave: 'updated_at', rotulo: 'Atualizado em', acessor: (s) => formatarDataHora(s.updated_at) },
];
