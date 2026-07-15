'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import type { ResultadoAcao } from '@/app/actions/submissoes';

const SITUACOES = ['concluido', 'paralisado', 'cancelado'] as const;
export type SituacaoProjeto = (typeof SITUACOES)[number];

const ROTULO: Record<SituacaoProjeto, string> = {
  concluido: 'concluído',
  paralisado: 'paralisado',
  cancelado: 'cancelado',
};

const schema = z.object({
  projetoId: z.string().uuid(),
  situacao: z.enum(SITUACOES),
  dataAcao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data da ação.'),
  motivo: z.string().trim().min(1, 'Informe o motivo.'),
});

export type EntradaSituacao = z.input<typeof schema>;

/**
 * Registra a mudança de situação de um projeto (concluído / paralisado /
 * cancelado): muda a fase e grava um evento na timeline com data e motivo.
 * Somente admin.
 */
export async function mudarSituacaoProjeto(entrada: EntradaSituacao): Promise<ResultadoAcao> {
  await exigirUsuario();
  const parsed = schema.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, erro: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }
  const { projetoId, situacao, dataAcao, motivo } = parsed.data;

  const supabase = await criarClienteServidor();

  // Nome só para a auditoria (RLS já garante que o usuário enxerga o projeto).
  const { data: proj } = await supabase
    .from('projetos')
    .select('nome')
    .eq('id', projetoId)
    .maybeSingle();

  // A permissão (admin OU secretaria do projeto) é imposta dentro da função.
  // RPC recém-criada: ainda não está nos tipos gerados, por isso o cast leve.
  const rpc = supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message: string } | null }>;
  const { error } = await rpc('mudar_situacao_projeto', {
    p_projeto_id: projetoId,
    p_situacao: situacao,
    p_data: dataAcao,
    p_motivo: motivo,
  });
  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'projetos',
    p_entidade_id: projetoId,
    p_descricao: `Projeto "${proj?.nome ?? projetoId}" marcado como ${ROTULO[situacao]}: ${motivo}`,
  });

  revalidatePath(`/admin/projetos/${projetoId}`);
  revalidatePath('/admin/projetos');
  revalidatePath(`/projetos/${projetoId}`);
  revalidatePath('/projetos');
  return { ok: true, dados: undefined };
}
