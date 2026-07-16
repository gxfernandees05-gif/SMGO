import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { comServico } from '@/lib/db';
import { enviarEmail } from '@/lib/email/resend';
import { emailRedefinicaoSenha } from '@/lib/email/templates';
import { siteUrl } from '@/lib/env';

const VALIDADE_RESET_MIN = 60;

/**
 * Gera um token de redefinição e envia o e-mail, se a conta existir.
 * Nunca revela se o e-mail existe — o chamador deve responder "enviado"
 * incondicionalmente (anti-enumeração).
 */
export async function solicitarRedefinicaoPara(email: string): Promise<void> {
  const conta = await comServico((db) =>
    db.uma<{ id: string; nome_completo: string | null }>(
      `select u.id, p.nome_completo
         from auth.users u
         left join public.profiles p on p.id = u.id
        where lower(u.email) = lower($1)`,
      [email],
    ),
  );

  if (!conta) return;

  // O token circula por e-mail; no banco fica só o hash. Um dump do banco
  // não permite redefinir a senha de ninguém.
  const token = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');

  await comServico((db) =>
    db.exec(
      `insert into auth.reset_tokens (token_hash, user_id, expira_em)
       values ($1, $2, now() + make_interval(mins => $3))`,
      [hash, conta.id, VALIDADE_RESET_MIN],
    ),
  );

  const { assunto, html, texto } = emailRedefinicaoSenha({
    url: `${siteUrl}/redefinir-senha?token=${token}`,
    nome: conta.nome_completo,
  });
  await enviarEmail({ para: email, assunto, html, texto });
}
