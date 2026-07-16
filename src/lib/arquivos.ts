import 'server-only';

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { envServidor } from '@/lib/env';

/**
 * Anexos em disco (substitui o Supabase Storage). Convenção de caminho
 * preservada — é ela que amarra o arquivo ao seu dono:
 *     {submission_id}/{id}-{nome_sanitizado}      fluxo autenticado
 *     publico/{token}/{id}-{nome_sanitizado}      fluxo por link público
 *
 * A autorização NÃO fica aqui: fica nas rotas de /api/anexos, que espelham as
 * antigas policies do Storage. Este módulo só garante que nenhum caminho
 * escapa de UPLOADS_DIR.
 */

export const TAMANHO_MAXIMO_ANEXO = 25 * 1024 * 1024;

export const MIMES_PERMITIDOS = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
  'image/png',
  'image/jpeg',
  'application/zip',
  'application/x-zip-compressed',
]);

function baseAnexos(): string {
  return path.resolve(envServidor().UPLOADS_DIR, 'anexos');
}

/**
 * Resolve um caminho relativo dentro de UPLOADS_DIR/anexos.
 * Lança se o resultado escapar da base (path traversal).
 */
export function caminhoAbsoluto(relativo: string): string {
  const base = baseAnexos();
  const absoluto = path.resolve(base, relativo);
  if (absoluto !== base && !absoluto.startsWith(base + path.sep)) {
    throw new Error(`Caminho de anexo inválido: ${relativo}`);
  }
  return absoluto;
}

export async function salvarAnexo(relativo: string, conteudo: Buffer | Uint8Array): Promise<void> {
  const destino = caminhoAbsoluto(relativo);
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, conteudo);
}

/** Devolve o conteúdo do anexo, ou null se não existir. */
export async function lerAnexo(relativo: string): Promise<Buffer | null> {
  try {
    return await readFile(caminhoAbsoluto(relativo));
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw erro;
  }
}

/** Primeiro segmento do caminho — o que as regras de acesso inspecionam. */
export function primeiroSegmento(relativo: string): string {
  return relativo.split('/')[0] ?? '';
}
