/**
 * Token de sessão assinado com HMAC-SHA256 via Web Crypto.
 *
 * Formato: `base64url(payload JSON) + '.' + base64url(assinatura)`.
 *
 * Usa Web Crypto (e não node:crypto) de propósito: o middleware roda no
 * runtime Edge, onde só a Web Crypto existe. A verificação aqui é barata e
 * NÃO consulta o banco — revogação (logout, senha trocada, conta bloqueada)
 * é responsabilidade de `sessaoAtual()`, que confere a linha em auth.sessions.
 */

export type PayloadSessao = {
  /** id do usuário (auth.users.id) — o que vira auth.uid() no banco. */
  sub: string;
  /** id da sessão (auth.sessions.id) — permite revogar uma sessão específica. */
  sid: string;
  /** expiração, epoch em segundos. */
  exp: number;
};

const encoder = new TextEncoder();

function paraBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(texto: string): Uint8Array | null {
  try {
    const b64 = texto.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  } catch {
    return null;
  }
}

async function chave(segredo: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function assinarToken(payload: PayloadSessao, segredo: string): Promise<string> {
  const corpo = paraBase64Url(encoder.encode(JSON.stringify(payload)));
  const assinatura = await crypto.subtle.sign('HMAC', await chave(segredo), encoder.encode(corpo));
  return `${corpo}.${paraBase64Url(assinatura)}`;
}

/**
 * Verifica assinatura e expiração. Devolve o payload ou null — nunca lança:
 * um cookie corrompido é tratado como "não logado", não como erro 500.
 */
export async function verificarToken(token: string, segredo: string): Promise<PayloadSessao | null> {
  const partes = token.split('.');
  if (partes.length !== 2) return null;

  const [corpo, assinaturaB64] = partes;
  const assinatura = deBase64Url(assinaturaB64);
  if (!assinatura) return null;

  const valida = await crypto.subtle.verify(
    'HMAC',
    await chave(segredo),
    assinatura as BufferSource,
    encoder.encode(corpo),
  );
  if (!valida) return null;

  const corpoBytes = deBase64Url(corpo);
  if (!corpoBytes) return null;

  try {
    const payload = JSON.parse(new TextDecoder().decode(corpoBytes)) as PayloadSessao;
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export const COOKIE_SESSAO = 'smgo_sessao';
/** 7 dias, em segundos. */
export const DURACAO_SESSAO_S = 7 * 24 * 60 * 60;
