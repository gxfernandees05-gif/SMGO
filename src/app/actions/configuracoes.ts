'use server';

import { revalidatePath } from 'next/cache';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';
import type { Json } from '@/types/database.types';

/**
 * `configuracoes.valor` é jsonb: um número precisa entrar como `10`, um texto
 * como `"SMGO"`. A UI edita tudo como string, então convertemos aqui.
 */
export async function salvarConfiguracao(chave: string, valorBruto: string): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  let valor: Json;
  try {
    // Aceita JSON válido (números, objetos, booleanos); o resto vira string.
    valor = JSON.parse(valorBruto) as Json;
  } catch {
    valor = valorBruto;
  }

  const { data, error } = await supabase
    .from('configuracoes')
    .update({ valor })
    .eq('chave', chave)
    .select('chave');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Configuração não encontrada.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'configuracoes',
    p_descricao: `Configuração "${chave}" alterada.`,
    p_metadata: { chave, valor } as Json,
  });

  revalidatePath('/admin/configuracoes');
  return { ok: true, dados: undefined };
}
