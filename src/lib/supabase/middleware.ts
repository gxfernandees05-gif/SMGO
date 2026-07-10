import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import type { Database } from '@/types/database.types';

/**
 * Renova a sessão e devolve o usuário validado.
 *
 * A resposta precisa carregar os cookies atualizados; por isso ela é criada
 * aqui e devolvida junto, em vez de o chamador criar a sua.
 */
export async function atualizarSessao(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getUser() valida o token contra o servidor de auth. getSession() apenas lê
  // o cookie e não serve para decisão de acesso.
  const { data: { user } } = await supabase.auth.getUser();

  return { response, user };
}
