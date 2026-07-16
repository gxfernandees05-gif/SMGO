import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import { comServico } from '@/lib/db';
import { sessaoAtual } from '@/lib/auth/sessao';
import type { Tables } from '@/types/database.types';

export type Perfil = Tables<'profiles'>;

/**
 * Perfil do usuário autenticado, ou null.
 *
 * `cache()` deduplica a chamada dentro de uma mesma renderização: layout,
 * página e componentes aninhados compartilham o mesmo resultado.
 *
 * `sessaoAtual()` valida assinatura, expiração E a linha em auth.sessions —
 * um cookie forjado ou uma sessão revogada param aqui.
 */
export const obterPerfil = cache(async (): Promise<Perfil | null> => {
  const sessao = await sessaoAtual();
  if (!sessao) return null;

  return comServico((db) =>
    db.uma<Perfil>('select * from public.profiles where id = $1', [sessao.userId]),
  );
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
