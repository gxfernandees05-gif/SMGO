import 'server-only';

import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import type { Database } from '@/types/database.types';

/**
 * Client anônimo, sem sessão.
 *
 * Usa a chave pública e o papel `anon`, que não tem policy em nenhuma tabela.
 * O único caminho de leitura/escrita disponível são as funções SECURITY DEFINER
 * `obter_formulario_publico` e `enviar_submissao_publica`, ambas exigindo token.
 *
 * Não persiste sessão: cada requisição é independente.
 */
export function criarClientePublico() {
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
