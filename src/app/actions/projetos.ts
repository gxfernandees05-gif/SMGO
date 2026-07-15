'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from '@/app/actions/submissoes';

const SITUACOES = ['concluido', 'paralisado', 'cancelado'] as const;
export type SituacaoProjeto = (typeof SITUACOES)[number];

const ROTULO: Record<SituacaoProjeto, string> = {
  concluido: 'concluído',
  paralisado: 'paralisado',
  cancelado: 'cancelado',
};
const TITULO: Record<SituacaoProjeto, string> = {
  concluido: 'Projeto concluído',
  paralisado: 'Projeto paralisado',
  cancelado: 'Projeto cancelado',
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
  const admin = await exigirAdmin();
  const parsed = schema.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, erro: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }
  const { projetoId, situacao, dataAcao, motivo } = parsed.data;

  const supabase = await criarClienteServidor();

  const { data: proj } = await supabase
    .from('projetos')
    .select('nome')
    .eq('id', projetoId)
    .maybeSingle();
  if (!proj) return { ok: false, erro: 'Projeto não encontrado.' };

  const { error: erroFase } = await supabase
    .from('projetos')
    .update({ fase: situacao })
    .eq('id', projetoId);
  if (erroFase) return { ok: false, erro: erroFase.message };

  // Meio-dia local evita o registro cair no dia anterior por fuso.
  const ocorridoEm = new Date(`${dataAcao}T12:00:00`).toISOString();

  const { error: erroEvento } = await supabase.from('projeto_eventos').insert({
    projeto_id: projetoId,
    tipo: 'situacao',
    titulo: TITULO[situacao],
    descricao: motivo,
    usuario_id: admin.id,
    ocorrido_em: ocorridoEm,
    metadata: { situacao, data: dataAcao },
  });
  if (erroEvento) return { ok: false, erro: erroEvento.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'projetos',
    p_entidade_id: projetoId,
    p_descricao: `Projeto "${proj.nome}" marcado como ${ROTULO[situacao]}: ${motivo}`,
  });

  revalidatePath(`/admin/projetos/${projetoId}`);
  revalidatePath('/admin/projetos');
  return { ok: true, dados: undefined };
}
