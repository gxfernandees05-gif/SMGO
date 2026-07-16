'use server';

import { revalidatePath } from 'next/cache';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';
import type { Json } from '@/types/database.types';

/**
 * `configuracoes.valor` é jsonb: um número precisa entrar como `10`, um texto
 * como `"SMGO"`. A UI edita tudo como string, então convertemos aqui.
 */
export async function salvarConfiguracao(chave: string, valorBruto: string): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  let valor: Json;
  try {
    // Aceita JSON válido (números, objetos, booleanos); o resto vira string.
    valor = JSON.parse(valorBruto) as Json;
  } catch {
    valor = valorBruto;
  }

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec('update public.configuracoes set valor = $1::jsonb where chave = $2', [
        JSON.stringify(valor),
        chave,
      ]);
      if (n > 0) {
        await db.exec(
          "select public.registrar_auditoria('alteracao', 'configuracoes', null, $1, $2::jsonb)",
          [`Configuração "${chave}" alterada.`, JSON.stringify({ chave, valor })],
        );
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Configuração não encontrada.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao salvar a configuração.' };
  }

  revalidatePath('/admin/configuracoes');
  return { ok: true, dados: undefined };
}
