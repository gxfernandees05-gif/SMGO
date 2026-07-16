'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comUsuario } from '@/lib/db';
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
  const perfil = await exigirUsuario();
  const parsed = schema.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, erro: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }
  const { projetoId, situacao, dataAcao, motivo } = parsed.data;

  try {
    await comUsuario(perfil.id, async (db) => {
      // Nome só para a auditoria (RLS já garante que o usuário enxerga o projeto).
      const proj = await db.uma<{ nome: string }>(
        'select nome from public.projetos where id = $1',
        [projetoId],
      );

      // A permissão (admin OU secretaria do projeto) é imposta dentro da função;
      // erros de negócio chegam como exceção com a mensagem amigável do banco.
      await db.exec('select public.mudar_situacao_projeto($1, $2, $3, $4)', [
        projetoId,
        situacao,
        dataAcao,
        motivo,
      ]);

      await db.exec("select public.registrar_auditoria('alteracao', 'projetos', $1, $2)", [
        projetoId,
        `Projeto "${proj?.nome ?? projetoId}" marcado como ${ROTULO[situacao]}: ${motivo}`,
      ]);
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível mudar a situação.' };
  }

  revalidatePath(`/admin/projetos/${projetoId}`);
  revalidatePath('/admin/projetos');
  revalidatePath(`/projetos/${projetoId}`);
  revalidatePath('/projetos');
  return { ok: true, dados: undefined };
}
