'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';

const esquema = z.object({
  nome_completo: z.string().trim().min(1, 'Informe seu nome.').max(120),
  cargo: z.string().trim().max(80).optional(),
  telefone: z.string().trim().max(20).optional(),
});

/**
 * Atualiza apenas os campos que o próprio usuário pode editar.
 *
 * `role`, `status` e `secretaria_id` NÃO entram aqui — o trigger
 * `profiles_protege_campos_sensiveis` rejeitaria a tentativa de qualquer forma,
 * mas não os enviar deixa a intenção explícita.
 */
export async function atualizarMeuPerfil(entrada: {
  nome_completo: string;
  cargo?: string;
  telefone?: string;
}): Promise<ResultadoAcao> {
  const perfil = await exigirUsuario();

  const parsed = esquema.safeParse(entrada);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, (db) =>
      db.exec(
        'update public.profiles set nome_completo = $1, cargo = $2, telefone = $3 where id = $4',
        [parsed.data.nome_completo, parsed.data.cargo || null, parsed.data.telefone || null, perfil.id],
      ),
    );
    if (afetadas === 0) return { ok: false, erro: 'Não foi possível atualizar o perfil.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível atualizar o perfil.' };
  }

  revalidatePath('/perfil');
  revalidatePath('/', 'layout');
  return { ok: true, dados: undefined };
}
