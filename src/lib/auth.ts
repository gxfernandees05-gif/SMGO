import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import { criarClienteServidor } from '@/lib/supabase/server';
import type { Tables } from '@/types/database.types';

export type Perfil = Tables<'profiles'>;

/**
 * Perfil do usuário autenticado, ou null.
 *
 * `cache()` deduplica a chamada dentro de uma mesma renderização: layout,
 * página e componentes aninhados compartilham o mesmo resultado.
 *
 * Usa getUser() (valida o JWT no servidor de auth), nunca getSession(),
 * cujo retorno vem do cookie e pode ser forjado.
 */
export const obterPerfil = cache(async (): Promise<Perfil | null> => {
  const supabase = await criarClienteServidor();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: perfil } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  return perfil ?? null;
});

/** Exige um usuário autenticado e ativo. Redireciona caso contrário. */
export async function exigirUsuario(): Promise<Perfil> {
  const perfil = await obterPerfil();

  if (!perfil) redirect('/login');
  if (perfil.status === 'bloqueado') redirect('/bloqueado');

  return perfil;
}

/** Exige um administrador ativo. */
export async function exigirAdmin(): Promise<Perfil> {
  const perfil = await exigirUsuario();

  if (perfil.role !== 'admin') redirect('/formularios');

  return perfil;
}

/** Rota inicial de acordo com o papel. */
export function rotaInicial(perfil: Perfil): string {
  return perfil.role === 'admin' ? '/admin' : '/formularios';
}
