'use server';

import { revalidatePath } from 'next/cache';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';

/**
 * Abre um novo rascunho clonando a versão publicada.
 *
 * A versão publicada é imutável (triggers `form_versions_imutavel` e
 * `form_sections_imutavel`), então editar um formulário significa,
 * necessariamente, criar a próxima versão.
 */
export async function criarRascunhoVersao(formId: string): Promise<ResultadoAcao<{ versaoId: string }>> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data: existente } = await supabase
    .from('form_versions')
    .select('id')
    .eq('form_id', formId)
    .eq('status', 'rascunho')
    .maybeSingle();

  if (existente) return { ok: true, dados: { versaoId: existente.id } };

  const { data: publicada } = await supabase
    .from('form_versions')
    .select('id, versao')
    .eq('form_id', formId)
    .eq('status', 'publicada')
    .single();

  if (!publicada) return { ok: false, erro: 'Nenhuma versão publicada para clonar.' };

  const { data: nova, error } = await supabase
    .from('form_versions')
    .insert({ form_id: formId, versao: publicada.versao + 1, status: 'rascunho' })
    .select('id')
    .single();

  if (error) return { ok: false, erro: error.message };

  // Clona seções, campos e opções da versão publicada para o novo rascunho.
  const { data: secoes } = await supabase
    .from('form_sections')
    .select('id, ordem, titulo, descricao')
    .eq('form_version_id', publicada.id)
    .order('ordem');

  for (const secao of secoes ?? []) {
    const { data: novaSecao } = await supabase
      .from('form_sections')
      .insert({
        form_version_id: nova.id,
        ordem: secao.ordem,
        titulo: secao.titulo,
        descricao: secao.descricao,
      })
      .select('id')
      .single();

    if (!novaSecao) continue;

    const { data: campos } = await supabase
      .from('form_fields')
      .select('*')
      .eq('form_section_id', secao.id)
      .order('ordem');

    for (const campo of campos ?? []) {
      const { data: novoCampo } = await supabase
        .from('form_fields')
        .insert({
          form_section_id: novaSecao.id,
          form_version_id: nova.id,
          ordem: campo.ordem,
          chave: campo.chave,
          label: campo.label,
          tipo: campo.tipo,
          obrigatorio: campo.obrigatorio,
          placeholder: campo.placeholder,
          ajuda: campo.ajuda,
          config: campo.config,
          condicional: campo.condicional,
          mapeia_projeto: campo.mapeia_projeto,
          largura: campo.largura,
        })
        .select('id')
        .single();

      if (!novoCampo) continue;

      const { data: opcoes } = await supabase
        .from('form_field_options')
        .select('ordem, valor, rotulo, permite_texto_livre')
        .eq('form_field_id', campo.id)
        .order('ordem');

      if (opcoes && opcoes.length > 0) {
        await supabase
          .from('form_field_options')
          .insert(opcoes.map((o) => ({ ...o, form_field_id: novoCampo.id })));
      }
    }
  }

  revalidatePath('/admin/formularios');
  return { ok: true, dados: { versaoId: nova.id } };
}

/**
 * Publica o rascunho. A função `publicar_versao_formulario` no banco congela o
 * schema_snapshot, arquiva a versão anterior e já abre o próximo rascunho —
 * tudo numa transação.
 */
export async function publicarVersao(
  versaoId: string,
  changelog: string,
): Promise<ResultadoAcao<{ proximoRascunho: string }>> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase.rpc('publicar_versao_formulario', {
    p_form_version_id: versaoId,
    p_changelog: changelog || undefined,
  });

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'publicacao',
    p_entidade: 'form_versions',
    p_entidade_id: versaoId,
    p_descricao: `Versão publicada. ${changelog}`.trim(),
  });

  revalidatePath('/admin/formularios');
  revalidatePath('/formularios');

  return { ok: true, dados: { proximoRascunho: data as string } };
}

export async function alternarAtivoFormulario(formId: string, ativo: boolean): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('forms')
    .update({ ativo })
    .eq('id', formId)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Formulário não encontrado.' };

  revalidatePath('/admin/formularios');
  revalidatePath('/formularios');
  return { ok: true, dados: undefined };
}
