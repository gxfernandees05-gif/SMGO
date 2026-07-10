'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';

const criarSchema = z.object({
  form_id: z.string().uuid(),
  secretaria_id: z.string().uuid(),
  descricao: z.string().trim().max(200).optional(),
  // ISO date; vazio = sem expiração.
  expira_em: z.string().optional(),
  max_usos: z.number().int().positive().optional(),
});

export type EntradaCriarLink = z.infer<typeof criarSchema>;

export async function criarLinkPublico(
  entrada: EntradaCriarLink,
): Promise<ResultadoAcao<{ token: string }>> {
  await exigirAdmin();

  const parsed = criarSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  const supabase = await criarClienteServidor();

  // O token é gerado pelo DEFAULT da coluna (16 bytes aleatórios em hex).
  // Gerá-lo no servidor Node não traria benefício e abriria espaço para erro.
  const { data, error } = await supabase
    .from('links_publicos')
    .insert({
      form_id: parsed.data.form_id,
      secretaria_id: parsed.data.secretaria_id,
      descricao: parsed.data.descricao || null,
      expira_em: parsed.data.expira_em || null,
      max_usos: parsed.data.max_usos ?? null,
    })
    .select('token')
    .single();

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'links_publicos',
    p_descricao: 'Link público criado.',
  });

  revalidatePath('/admin/links');
  return { ok: true, dados: { token: data.token } };
}

/**
 * Revogar é definitivo por design: o token continua na tabela (para o histórico
 * das submissões que o usaram) mas para de funcionar imediatamente.
 */
export async function alternarLinkPublico(id: string, ativo: boolean): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('links_publicos')
    .update({ ativo })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Link não encontrado.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'links_publicos',
    p_entidade_id: id,
    p_descricao: ativo ? 'Link reativado.' : 'Link revogado.',
  });

  revalidatePath('/admin/links');
  return { ok: true, dados: undefined };
}

export async function aprovarSubmissao(id: string): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { error } = await supabase.rpc('aprovar_submissao', { p_submission_id: id });
  if (error) return { ok: false, erro: error.message.replace(/^.*?:\s*/, '') };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'submissions',
    p_entidade_id: id,
    p_descricao: 'Submissão aprovada e incorporada ao painel.',
  });

  revalidatePath('/admin/submissoes');
  revalidatePath('/admin/projetos');
  revalidatePath('/admin');
  return { ok: true, dados: undefined };
}

export async function devolverSubmissao(id: string, motivo: string): Promise<ResultadoAcao> {
  await exigirAdmin();

  if (!motivo.trim()) return { ok: false, erro: 'Informe o motivo da devolução.' };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc('devolver_submissao', {
    p_submission_id: id,
    p_motivo: motivo.trim(),
  });

  if (error) return { ok: false, erro: error.message.replace(/^.*?:\s*/, '') };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'submissions',
    p_entidade_id: id,
    p_descricao: `Submissão devolvida: ${motivo.trim()}`,
  });

  revalidatePath('/admin/submissoes');
  return { ok: true, dados: undefined };
}
