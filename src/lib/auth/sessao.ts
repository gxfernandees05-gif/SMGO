import 'server-only';

import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { comServico } from '@/lib/db';
import { envServidor } from '@/lib/env';
import {
  COOKIE_SESSAO,
  DURACAO_SESSAO_S,
  assinarToken,
  verificarToken,
} from '@/lib/auth/token';

/**
 * Sessões: o cookie prova a identidade (HMAC), a linha em auth.sessions prova
 * que a sessão ainda vale (revogação). O middleware confere só o cookie —
 * barato, sem banco; quem decide acesso de verdade passa por aqui.
 */

export type Sessao = { userId: string; sid: string };

/** Cria a sessão no banco e grava o cookie. Chamar apenas em Server Action. */
export async function criarSessao(userId: string): Promise<void> {
  const sid = randomUUID();
  const exp = Math.floor(Date.now() / 1000) + DURACAO_SESSAO_S;

  await comServico((db) =>
    db.exec('insert into auth.sessions (id, user_id, expira_em) values ($1, $2, to_timestamp($3))', [
      sid,
      userId,
      exp,
    ]),
  );

  const token = await assinarToken({ sub: userId, sid, exp }, envServidor().SESSION_SECRET);
  const store = await cookies();
  store.set(COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: DURACAO_SESSAO_S,
  });
}

/**
 * Sessão validada: assinatura + expiração + linha viva em auth.sessions.
 * Devolve null para cookie ausente, forjado, expirado ou revogado.
 */
export async function sessaoAtual(): Promise<Sessao | null> {
  const store = await cookies();
  const bruto = store.get(COOKIE_SESSAO)?.value;
  if (!bruto) return null;

  const payload = await verificarToken(bruto, envServidor().SESSION_SECRET);
  if (!payload) return null;

  const viva = await comServico((db) =>
    db.valor<boolean>(
      'select true from auth.sessions where id = $1 and user_id = $2 and expira_em > now()',
      [payload.sid, payload.sub],
    ),
  );

  return viva ? { userId: payload.sub, sid: payload.sid } : null;
}

/** Encerra a sessão atual (linha + cookie). Chamar apenas em Server Action. */
export async function destruirSessao(): Promise<void> {
  const store = await cookies();
  const bruto = store.get(COOKIE_SESSAO)?.value;

  if (bruto) {
    const payload = await verificarToken(bruto, envServidor().SESSION_SECRET);
    if (payload) {
      await comServico((db) => db.exec('delete from auth.sessions where id = $1', [payload.sid]));
    }
  }

  store.delete(COOKIE_SESSAO);
}

/** Revoga TODAS as sessões de um usuário (troca de senha, bloqueio, exclusão). */
export async function invalidarSessoesDoUsuario(userId: string): Promise<void> {
  await comServico((db) => db.exec('delete from auth.sessions where user_id = $1', [userId]));
}
