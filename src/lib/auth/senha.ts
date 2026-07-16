import 'server-only';

import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';

function scrypt(senha: string, salt: Buffer, tamanho: number, opcoes: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(senha, salt, tamanho, opcoes, (erro, chave) => (erro ? reject(erro) : resolve(chave)));
  });
}

/**
 * Hash de senha com scrypt (node:crypto) — sem dependência externa.
 * Formato armazenado: `scrypt:N:r:p:salt_b64:hash_b64`.
 */
const N = 16384;
const R = 8;
const P = 1;
const TAMANHO = 64;

export async function gerarHashSenha(senha: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = (await scrypt(senha, salt, TAMANHO, { N, r: R, p: P })) as Buffer;
  return `scrypt:${N}:${R}:${P}:${salt.toString('base64')}:${hash.toString('base64')}`;
}

export async function verificarSenha(senha: string, armazenado: string | null): Promise<boolean> {
  if (!armazenado) return false;

  const partes = armazenado.split(':');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;

  const [, n, r, p, saltB64, hashB64] = partes;
  const salt = Buffer.from(saltB64, 'base64');
  const esperado = Buffer.from(hashB64, 'base64');

  try {
    const calculado = (await scrypt(senha, salt, esperado.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    })) as Buffer;
    return timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}
