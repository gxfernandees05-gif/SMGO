/**
 * Sanitiza um termo antes de interpolá-lo num filtro do PostgREST.
 *
 * O filtro `.or("nome.ilike.%TERMO%,codigo.ilike.%TERMO%")` é uma STRING
 * enviada na query. Um termo contendo vírgula, parênteses ou ponto quebra o
 * parser e permite ao usuário anexar condições próprias — injeção de filtro.
 * (O RLS continua valendo, mas o resultado da consulta deixa de ser o pedido.)
 *
 * Removemos os metacaracteres do parser e os curingas do LIKE, para que o
 * termo seja tratado como texto literal.
 */
export function sanitizarTermoBusca(termo: string): string {
  return termo
    .replace(/[,()."'\\]/g, ' ')
    .replace(/[%_]/g, ' ') // curingas do LIKE
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}
