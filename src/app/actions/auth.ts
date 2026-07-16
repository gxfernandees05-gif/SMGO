'use server';

import { createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comServico, comUsuario } from '@/lib/db';
import { criarSessao, destruirSessao, invalidarSessoesDoUsuario, sessaoAtual } from '@/lib/auth/sessao';
import { gerarHashSenha, verificarSenha } from '@/lib/auth/senha';
import { solicitarRedefinicaoPara } from '@/lib/auth/redefinicao';

const loginSchema = z.object({
  email: z.string().email('E-mail inválido.'),
  senha: z.string().min(1, 'Informe a senha.'),
  proximo: z.string().optional(),
});

export type EstadoLogin = { erro?: string };

export async function entrar(_estado: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    senha: formData.get('senha'),
    proximo: formData.get('proximo') ?? undefined,
  });

  if (!parsed.success) {
    return { erro: parsed.error.issues[0].message };
  }

  const conta = await comServico((db) =>
    db.uma<{ id: string; encrypted_password: string | null; role: string; status: string }>(
      `select u.id, u.encrypted_password, p.role, p.status
         from auth.users u
         join public.profiles p on p.id = u.id
        where lower(u.email) = lower($1)`,
      [parsed.data.email],
    ),
  );

  // Mensagem genérica de propósito: distinguir "e-mail não existe" de
  // "senha errada" entrega uma lista de usuários válidos a quem sondar.
  // A senha é verificada mesmo sem conta para não denunciar pela latência.
  const senhaOk = await verificarSenha(parsed.data.senha, conta?.encrypted_password ?? null);
  if (!conta || !senhaOk) {
    return { erro: 'E-mail ou senha incorretos.' };
  }

  if (conta.status === 'bloqueado') {
    return { erro: 'Sua conta está bloqueada. Procure o administrador.' };
  }

  await criarSessao(conta.id);

  await comUsuario(conta.id, async (db) => {
    await db.exec('update public.profiles set ultimo_login_em = now() where id = $1', [conta.id]);
    await db.exec(
      "select public.registrar_auditoria('login', 'profiles', $1, 'Login realizado.')",
      [conta.id],
    );
  });

  revalidatePath('/', 'layout');

  const destino = parsed.data.proximo?.startsWith('/') ? parsed.data.proximo : null;
  redirect(destino ?? (conta.role === 'admin' ? '/admin' : '/formularios'));
}

export async function sair() {
  const sessao = await sessaoAtual();

  if (sessao) {
    await comUsuario(sessao.userId, (db) =>
      db.exec("select public.registrar_auditoria('logout', 'profiles', $1, 'Logout realizado.')", [
        sessao.userId,
      ]),
    );
  }

  await destruirSessao();
  revalidatePath('/', 'layout');
  redirect('/login');
}

export type EstadoRedefinicao = { erro?: string; enviado?: boolean };

export async function solicitarRedefinicao(
  _estado: EstadoRedefinicao,
  formData: FormData,
): Promise<EstadoRedefinicao> {
  const email = String(formData.get('email') ?? '');
  const parsed = z.string().email().safeParse(email);

  if (!parsed.success) return { erro: 'E-mail inválido.' };

  await solicitarRedefinicaoPara(parsed.data);

  // Sempre "enviado", mesmo se a conta não existir: revelar o contrário
  // permitiria enumerar e-mails válidos.
  return { enviado: true };
}

export async function redefinirSenha(_estado: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const senha = String(formData.get('senha') ?? '');
  const confirmacao = String(formData.get('confirmacao') ?? '');
  const token = String(formData.get('token') ?? '');

  if (senha.length < 8) return { erro: 'A senha deve ter ao menos 8 caracteres.' };
  if (senha !== confirmacao) return { erro: 'As senhas não coincidem.' };
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return { erro: 'Link inválido ou expirado. Solicite um novo.' };
  }

  const hash = createHash('sha256').update(token).digest('hex');
  const novoHashSenha = await gerarHashSenha(senha);

  const userId = await comServico(async (db) => {
    // Marcar como usado e trocar a senha na MESMA transação: o token não pode
    // valer duas vezes nem sobrar meio-aplicado.
    const linha = await db.uma<{ user_id: string }>(
      `update auth.reset_tokens
          set usado_em = now()
        where token_hash = $1 and usado_em is null and expira_em > now()
        returning user_id`,
      [hash],
    );
    if (!linha) return null;

    await db.exec('update auth.users set encrypted_password = $1, updated_at = now() where id = $2', [
      novoHashSenha,
      linha.user_id,
    ]);
    return linha.user_id;
  });

  if (!userId) return { erro: 'Não foi possível redefinir a senha. Solicite um novo link.' };

  // Sessões antigas morrem junto com a senha antiga.
  await invalidarSessoesDoUsuario(userId);
  await criarSessao(userId);

  redirect('/inicio');
}
