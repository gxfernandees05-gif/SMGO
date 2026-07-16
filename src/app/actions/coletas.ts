'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comUsuario } from '@/lib/db';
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
  const perfil = await exigirAdmin();

  const parsed = criarSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  try {
    await comUsuario(perfil.id, async (db) => {
      await db.exec(
        'insert into public.coletas (form_id, nome, abre_em, fecha_em) values ($1, $2, $3, $4)',
        [parsed.data.form_id, parsed.data.nome, parsed.data.abre_em, parsed.data.fecha_em],
      );
      await db.exec("select public.registrar_auditoria('criacao', 'coletas', null, $1)", [
        `Coleta "${parsed.data.nome}" criada.`,
      ]);
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar a coleta.' };
  }

  revalidatePath('/admin/coletas');
  return { ok: true, dados: undefined };
}

export async function alternarColeta(id: string, ativo: boolean): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
  const afetadas = await comUsuario(perfil.id, (db) =>
    db.exec('update public.coletas set ativo = $1 where id = $2', [ativo, id]),
  );

  if (afetadas === 0) return { ok: false, erro: 'Coleta não encontrada.' };

  revalidatePath('/admin/coletas');
  return { ok: true, dados: undefined };
}
