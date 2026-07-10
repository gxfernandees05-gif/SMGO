import type { Enums } from '@/types/database.types';

export type TipoCampo = Enums<'field_type'>;

/** Fonte dinâmica de opções: o renderer busca da tabela em vez de form_field_options. */
export type FonteOpcoes = 'secretarias' | 'empresas' | 'bairros' | 'projetos';

export type OperadorCondicional = 'igual' | 'diferente' | 'preenchido' | 'vazio';

export type Condicional = {
  campo: string;
  operador: OperadorCondicional;
  valor?: string;
};

export type ConfigCampo = {
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  /** Linhas de um textarea. */
  linhas?: number;
  /** Colunas do grid de opções. */
  colunas?: number;
  mascara?: string;
  fonte?: FonteOpcoes;
  accept?: string[];
  multiplo?: boolean;
  maxArquivos?: number;
};

export type OpcaoCampo = {
  valor: string;
  rotulo: string;
  permite_texto_livre: boolean;
};

export type CampoFormulario = {
  id: string;
  ordem: number;
  chave: string;
  label: string;
  tipo: TipoCampo;
  obrigatorio: boolean;
  placeholder: string | null;
  ajuda: string | null;
  config: ConfigCampo;
  condicional: Condicional | null;
  mapeia_projeto: string | null;
  largura: 'full' | 'half' | 'third';
  opcoes: OpcaoCampo[];
};

export type SecaoFormulario = {
  id: string;
  ordem: number;
  titulo: string;
  descricao: string | null;
  campos: CampoFormulario[];
};

/** Espelha exatamente o jsonb produzido por public.montar_schema_snapshot(). */
export type SchemaFormulario = {
  form_version_id: string;
  secoes: SecaoFormulario[];
};

export type Coordenadas = { lat: number; lng: number };

export type ArquivoAnexado = {
  storage_path: string;
  nome: string;
  tamanho: number;
  mime: string;
};

/** Objeto plano gravado em submissions.dados. */
export type ValoresFormulario = Record<string, unknown>;

/**
 * Sufixo da caixa de texto que acompanha uma opção "Outro: ______".
 * Fica em `dados` como uma chave irmã (ex.: `area_tematica__outro`) e, por não
 * existir em form_fields, é ignorada pela projeção em submission_answers.
 */
export const SUFIXO_TEXTO_LIVRE = '__outro';

export function chaveTextoLivre(chave: string): string {
  return `${chave}${SUFIXO_TEXTO_LIVRE}`;
}

/** Percorre todos os campos de todas as seções, em ordem. */
export function todosOsCampos(schema: SchemaFormulario): CampoFormulario[] {
  return [...schema.secoes]
    .sort((a, b) => a.ordem - b.ordem)
    .flatMap((s) => [...s.campos].sort((a, b) => a.ordem - b.ordem));
}
