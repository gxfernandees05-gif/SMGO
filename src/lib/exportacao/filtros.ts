/**
 * Utilitários dos Route Handlers de exportação.
 *
 * A validação de enum e de datas vive em `@/lib/enums` — é a mesma usada pelas
 * telas. Aqui ficam apenas os re-exports e o preparo do corpo da resposta.
 */
export { sanitizarTermoBusca } from '@/lib/busca';

export {
  comoAno,
  comoCronograma,
  comoData,
  comoFase,
  comoPrioridade,
  comoRisco,
  comoStatusSubmissao,
} from '@/lib/enums';

/**
 * `BodyInit` do TypeScript não aceita `Uint8Array<ArrayBufferLike>` — o tipo
 * que o Node devolve — ainda que seja válido em runtime. Copiar para um
 * ArrayBuffer concreto resolve sem recorrer a `as BodyInit`.
 */
export function paraCorpoResposta(corpo: string | Uint8Array): BodyInit {
  if (typeof corpo === 'string') return corpo;

  const buffer = new ArrayBuffer(corpo.byteLength);
  new Uint8Array(buffer).set(corpo);
  return buffer;
}
