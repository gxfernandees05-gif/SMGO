'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';

const criarSchema = z
  .object({
    form_id: z.string().uuid(),
    nome: z.string().trim().min(1, 'Informe um nome para a coleta.').max(120),
    abre_em: z.string().min(1, 'Informe a data de abertura.'),
    fecha_em: z.string().min(1, 'Informe a data de fechamento.'),
  })
  .refine((d) => d.fecha_em >= d.abre_em, {
    message: 'O fechamento deve ser igual ou depois da abertura.',
    path: ['fecha_em'],
  });

export type EntradaCriarColeta = z.infer<typeof criarSchema>;

export async function criarColeta(entrada: EntradaCriarColeta): Promise<ResultadoAcao> {
  await exigirAdmin();

  const parsed = criarSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from('coletas').insert({
    form_id: parsed.data.form_id,
    nome: parsed.data.nome,
    abre_em: parsed.data.abre_em,
    fecha_em: parsed.data.fecha_em,
  });

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'coletas',
    p_descricao: `Coleta "${parsed.data.nome}" criada.`,
  });

  revalidatePath('/admin/coletas');
  return { ok: true, dados: undefined };
}

export async function alternarColeta(id: string, ativo: boolean): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('coletas')
    .update({ ativo })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Coleta não encontrada.' };

  revalidatePath('/admin/coletas');
  return { ok: true, dados: undefined };
}
