/**
 * Paleta única dos gráficos. O mesmo conceito precisa ter a mesma cor em toda
 * a aplicação — as etiquetas em `components/comum/etiquetas.tsx` usam os
 * mesmos tons.
 *
 * Valores em hex porque o Recharts escreve direto no atributo `fill` do SVG e
 * não resolve `var(--cor)` em todos os navegadores.
 */
export const CORES_CATEGORICAS = [
  '#38bdf8', // sky
  '#a78bfa', // violet
  '#fbbf24', // amber
  '#34d399', // emerald
  '#f87171', // red
  '#f472b6', // pink
  '#60a5fa', // blue
  '#4ade80', // green
  '#fb923c', // orange
  '#22d3ee', // cyan
];

export const CORES_FASE: Record<string, string> = {
  planejamento: '#60a5fa',
  licitacao: '#c084fc',
  execucao: '#fbbf24',
  concluido: '#4ade80',
  paralisado: '#f87171',
  cancelado: '#94a3b8',
};

export const CORES_RISCO: Record<string, string> = {
  nenhum: '#64748b',
  baixo: '#4ade80',
  medio: '#fbbf24',
  alto: '#f87171',
};

export const EIXO = '#71717a';
export const GRADE = '#27272a';

export function corCategorica(indice: number): string {
  return CORES_CATEGORICAS[indice % CORES_CATEGORICAS.length];
}
