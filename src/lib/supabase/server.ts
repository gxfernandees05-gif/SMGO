import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { env, envServidor } from '@/lib/env';
import type { Database } from '@/types/database.types';

/**
 * Client de servidor ligado aos cookies da requisição.
 * Respeita RLS: a identidade é a do usuário logado.
 */
export async function criarClienteServidor() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Components não podem escrever cookies. O middleware já
            // renova a sessão, então ignorar aqui é seguro.
          }
        },
      },
    },
  );
}

/**
 * Client administrativo: IGNORA RLS.
 *
 * Use apenas em Route Handlers/Server Actions que já verificaram que o
 * chamador é administrador. Nunca exponha o resultado direto ao cliente sem
 * filtrar. Não persiste sessão, para não vazar identidade entre requisições.
 */
export function criarClienteAdmin() {
  const { SUPABASE_SERVICE_ROLE_KEY } = envServidor();

  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
