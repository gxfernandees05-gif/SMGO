'use server';

import { revalidatePath } from 'next/cache';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import { construirEsquema } from '@/lib/formularios/zod';
import { limparCamposOcultos } from '@/lib/formularios/condicional';
import { extrairVinculos, normalizarDados } from '@/lib/formularios/servidor';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

export type ResultadoAcao<T = void> =
  | { ok: true; dados: T }
  | { ok: false; erro: string; camposComErro?: Record<string, string> };

/** Carrega o snapshot congelado da versão. É a fonte da verdade da validação. */
async function carregarSchema(formVersionId: string): Promise<SchemaFormulario | null> {
  const supabase = await criarClienteServidor();

  const { data } = await supabase
    .from('form_versions')
    .select('schema_snapshot, status')
    .eq('id', formVersionId)
    .single();

  if (!data?.schema_snapshot) return null;
  return data.schema_snapshot as unknown as SchemaFormulario;
}

/**
 * Cria ou atualiza o rascunho do usuário.
 *
 * Não valida obrigatoriedade — um rascunho é, por definição, incompleto.
 * Mas normaliza e filtra as chaves: nada que não pertença à versão entra.
 */
export async function salvarRascunho(entrada: {
  formId: string;
  formVersionId: string;
  submissionId?: string;
  dados: ValoresFormulario;
  projetoId?: string | null;
}): Promise<ResultadoAcao<{ submissionId: string; percentual: number }>> {
  const perfil = await exigirUsuario();
  const supabase = await criarClienteServidor();

  // Vínculo a projeto: um usuário comum só pode preencher projetos da própria
  // secretaria (o admin, qualquer um). Impede forjar o projeto_id de outra.
  if (entrada.projetoId && perfil.role !== 'admin') {
    const { data: proj } = await supabase
      .from('projetos')
      .select('secretaria_id')
      .eq('id', entrada.projetoId)
      .maybeSingle();
    if (!proj || proj.secretaria_id !== perfil.secretaria_id) {
      return { ok: false, erro: 'Você não tem acesso a este projeto.' };
    }
  }

  const schema = await carregarSchema(entrada.formVersionId);
  if (!schema) return { ok: false, erro: 'Versão de formulário não encontrada ou não publicada.' };

  const campos = todosOsCampos(schema);
  const limpos = limparCamposOcultos(campos, entrada.dados);
  const dados = normalizarDados(schema, limpos);

  // Não-admin: a secretaria é sempre a do próprio perfil. Sobrescreve qualquer
  // valor enviado pelo cliente antes de derivar os vínculos — impede forjar.
  if (perfil.role !== 'admin' && perfil.secretaria_id) {
    const campoSec = campos.find((c) => c.config.fonte === 'secretarias');
    if (campoSec) (dados as Record<string, unknown>)[campoSec.chave] = perfil.secretaria_id;
  }

  const vinculos = extrairVinculos(schema, dados);

  if (entrada.submissionId) {
    // RLS permite UPDATE apenas em rascunho do próprio usuário. Um UPDATE
    // barrado por policy não lança erro: ele afeta zero linhas. Por isso
    // pedimos o retorno e checamos se veio alguma.
    const { data, error } = await supabase
      .from('submissions')
      .update({ dados: dados as never, ...vinculos, projeto_id: entrada.projetoId ?? null })
      .eq('id', entrada.submissionId)
      .eq('status', 'rascunho')
      .select('id, percentual_preenchimento');

    if (error) return { ok: false, erro: error.message };
    if (!data || data.length === 0) {
      return { ok: false, erro: 'Rascunho não encontrado ou já enviado.' };
    }

    revalidatePath('/formularios');
    return { ok: true, dados: { submissionId: data[0].id, percentual: data[0].percentual_preenchimento } };
  }

  const { data, error } = await supabase
    .from('submissions')
    .insert({
      form_id: entrada.formId,
      form_version_id: entrada.formVersionId,
      created_by: perfil.id,
      dados: dados as never,
      projeto_id: entrada.projetoId ?? null,
      ...vinculos,
    })
    .select('id, percentual_preenchimento')
    .single();

  if (error) {
    // Índice parcial submissions_um_rascunho_por_usuario_versao.
    if (error.code === '23505') {
      return { ok: false, erro: 'Você já possui um rascunho aberto para este formulário.' };
    }
    return { ok: false, erro: error.message };
  }

  revalidatePath('/formularios');
  return { ok: true, dados: { submissionId: data.id, percentual: data.percentual_preenchimento } };
}

/**
 * Envia o rascunho.
 *
 * A validação é REFEITA aqui contra o snapshot. O Zod do cliente é conforto de
 * UX; quem decide é o servidor.
 */
export async function enviarSubmissao(submissionId: string): Promise<ResultadoAcao<{ protocolo: string }>> {
  await exigirUsuario();
  const supabase = await criarClienteServidor();

  const { data: submissao, error: erroBusca } = await supabase
    .from('submissions')
    .select('id, form_version_id, dados, status, protocolo')
    .eq('id', submissionId)
    .single();

  if (erroBusca || !submissao) return { ok: false, erro: 'Rascunho não encontrado.' };
  if (submissao.status !== 'rascunho') return { ok: false, erro: 'Este formulário já foi enviado.' };

  const schema = await carregarSchema(submissao.form_version_id);
  if (!schema) return { ok: false, erro: 'Versão de formulário indisponível.' };

  const campos = todosOsCampos(schema);
  const dados = limparCamposOcultos(campos, (submissao.dados ?? {}) as ValoresFormulario);

  const resultado = construirEsquema(schema).safeParse(dados);

  if (!resultado.success) {
    const camposComErro: Record<string, string> = {};
    for (const issue of resultado.error.issues) {
      const chave = String(issue.path[0] ?? '');
      if (chave && !camposComErro[chave]) camposComErro[chave] = issue.message;
    }
    return {
      ok: false,
      erro: 'Existem campos obrigatórios não preenchidos.',
      camposComErro,
    };
  }

  const { data, error } = await supabase
    .from('submissions')
    .update({ status: 'enviado', submitted_at: new Date().toISOString() })
    .eq('id', submissionId)
    .eq('status', 'rascunho')
    .select('protocolo');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Não foi possível enviar. Recarregue a página.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'submissions',
    p_entidade_id: submissionId,
    p_descricao: `Formulário enviado (protocolo ${data[0].protocolo}).`,
  });

  revalidatePath('/formularios');
  revalidatePath('/minhas-submissoes');

  return { ok: true, dados: { protocolo: data[0].protocolo } };
}

export async function excluirRascunho(submissionId: string): Promise<ResultadoAcao> {
  await exigirUsuario();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('submissions')
    .delete()
    .eq('id', submissionId)
    .eq('status', 'rascunho')
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Rascunho não encontrado.' };

  revalidatePath('/formularios');
  revalidatePath('/minhas-submissoes');
  return { ok: true, dados: undefined };
}
