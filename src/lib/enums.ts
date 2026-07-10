/**
 * Validadores de enum para valores vindos da query string.
 *
 * Passar uma string arbitrária a `.eq('fase', v)` faz o Postgres falhar ao
 * converter para o tipo enum. Validar contra a lista fechada resolve isso e
 * elimina a necessidade de `as never` no supabase-js.
 */
import type { Enums } from '@/types/database.types';

export const FASES = [
  'planejamento',
  'licitacao',
  'execucao',
  'concluido',
  'paralisado',
  'cancelado',
] as const;

export const RISCOS = ['nenhum', 'baixo', 'medio', 'alto'] as const;
export const PRIORIDADES = ['muito_alta', 'alta', 'media', 'baixa'] as const;
export const CRONOGRAMAS = ['adiantado', 'no_prazo', 'pequeno_atraso', 'atraso_significativo'] as const;
export const STATUS_SUBMISSAO = ['rascunho', 'enviado', 'em_analise', 'aprovado', 'devolvido'] as const;

export const ACOES_AUDITORIA = [
  'login',
  'logout',
  'criacao',
  'alteracao',
  'exclusao',
  'download',
  'exportacao',
  'upload',
  'publicacao',
] as const;

/** `historico.acao` é um enum DIFERENTE de `auditoria.acao`. */
export const ACOES_HISTORICO = ['insert', 'update', 'delete'] as const;

export function comoEnum<T extends readonly string[]>(
  valor: string | null | undefined,
  permitidos: T,
): T[number] | undefined {
  return valor && (permitidos as readonly string[]).includes(valor)
    ? (valor as T[number])
    : undefined;
}

export const comoFase = (v?: string | null): Enums<'projeto_fase'> | undefined => comoEnum(v, FASES);
export const comoRisco = (v?: string | null): Enums<'nivel_risco'> | undefined => comoEnum(v, RISCOS);
export const comoPrioridade = (v?: string | null): Enums<'prioridade'> | undefined =>
  comoEnum(v, PRIORIDADES);
export const comoCronograma = (v?: string | null): Enums<'situacao_cronograma'> | undefined =>
  comoEnum(v, CRONOGRAMAS);
export const comoStatusSubmissao = (v?: string | null): Enums<'submission_status'> | undefined =>
  comoEnum(v, STATUS_SUBMISSAO);
export const comoAcaoAuditoria = (v?: string | null): Enums<'audit_action'> | undefined =>
  comoEnum(v, ACOES_AUDITORIA);
export const comoAcaoHistorico = (v?: string | null): Enums<'historico_acao'> | undefined =>
  comoEnum(v, ACOES_HISTORICO);

/** Ano plausível, ou undefined. Evita mandar `NaN` ao PostgREST. */
export function comoAno(v?: string | null): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : undefined;
}

/** Data ISO (YYYY-MM-DD) válida, ou undefined. */
export function comoData(v?: string | null): string | undefined {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  return Number.isNaN(Date.parse(v)) ? undefined : v;
}
