'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor } from '@/lib/supabase/server';
import { siteUrl } from '@/lib/env';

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

  const supabase = await criarClienteServidor();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.senha,
  });

  if (error) {
    // Mensagem genérica de propósito: distinguir "e-mail não existe" de
    // "senha errada" entrega uma lista de usuários válidos a quem sondar.
    return { erro: 'E-mail ou senha incorretos.' };
  }

  const { data: perfil } = await supabase
    .from('profiles')
    .select('role, status')
    .eq('id', data.user.id)
    .single();

  if (perfil?.status === 'bloqueado') {
    await supabase.auth.signOut();
    return { erro: 'Sua conta está bloqueada. Procure o administrador.' };
  }

  await supabase.from('profiles').update({ ultimo_login_em: new Date().toISOString() }).eq('id', data.user.id);
  await supabase.rpc('registrar_auditoria', {
    p_acao: 'login',
    p_entidade: 'profiles',
    p_entidade_id: data.user.id,
    p_descricao: 'Login realizado.',
  });

  revalidatePath('/', 'layout');

  const destino = parsed.data.proximo?.startsWith('/') ? parsed.data.proximo : null;
  redirect(destino ?? (perfil?.role === 'admin' ? '/admin' : '/formularios'));
}

export async function sair() {
  const supabase = await criarClienteServidor();

  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    await supabase.rpc('registrar_auditoria', {
      p_acao: 'logout',
      p_entidade: 'profiles',
      p_entidade_id: user.id,
      p_descricao: 'Logout realizado.',
    });
  }

  await supabase.auth.signOut();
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

  const supabase = await criarClienteServidor();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${siteUrl}/redefinir-senha`,
  });

  // Sempre "enviado", mesmo se a conta não existir: revelar o contrário
  // permitiria enumerar e-mails válidos.
  return { enviado: true };
}

export async function redefinirSenha(_estado: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const senha = String(formData.get('senha') ?? '');
  const confirmacao = String(formData.get('confirmacao') ?? '');

  if (senha.length < 8) return { erro: 'A senha deve ter ao menos 8 caracteres.' };
  if (senha !== confirmacao) return { erro: 'As senhas não coincidem.' };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.updateUser({ password: senha });

  if (error) return { erro: 'Não foi possível redefinir a senha. Solicite um novo link.' };

  redirect('/inicio');
}
