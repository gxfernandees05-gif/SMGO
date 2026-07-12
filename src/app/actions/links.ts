'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import { siteUrl } from '@/lib/env';
import { enviarEmail } from '@/lib/email/resend';
import { emailConviteLink } from '@/lib/email/templates';
import { formatarData } from '@/lib/formatadores';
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
): Promise<ResultadoAcao<{ id: string; token: string }>> {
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
    .select('id, token')
    .single();

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'links_publicos',
    p_entidade_id: data.id,
    p_descricao: 'Link público criado.',
  });

  revalidatePath('/admin/links');
  return { ok: true, dados: { id: data.id, token: data.token } };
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

// Ordem das fases que têm formulário próprio. concluido/paralisado/cancelado
// não têm "próxima fase" a preencher.
const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
type FaseComForm = (typeof ORDEM_FASES)[number];

const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

/**
 * Gera um link público AMARRADO a um projeto.
 *
 *   'atualizar' → formulário da fase ATUAL do projeto (corrige os dados).
 *   'proxima'   → formulário da PRÓXIMA fase (avança o projeto).
 *
 * O envio por esse link atualiza o projeto (após aprovação) em vez de criar
 * outro, e leva as Informações Gerais pré-preenchidas.
 */
export async function criarLinkDoProjeto(
  projetoId: string,
  tipo: 'atualizar' | 'proxima',
): Promise<ResultadoAcao<{ id: string; token: string }>> {
  await exigirAdmin();

  const supabase = await criarClienteServidor();

  const { data: projeto } = await supabase
    .from('projetos')
    .select('id, secretaria_id, fase')
    .eq('id', projetoId)
    .single();

  if (!projeto) return { ok: false, erro: 'Projeto não encontrado.' };
  if (!projeto.secretaria_id) {
    return { ok: false, erro: 'O projeto não tem secretaria definida. Defina-a antes de gerar o link.' };
  }

  const indiceAtual = ORDEM_FASES.indexOf(projeto.fase as FaseComForm);
  if (indiceAtual < 0) {
    return { ok: false, erro: `Não há formulário para a fase "${projeto.fase}".` };
  }

  const faseAlvo = tipo === 'atualizar' ? ORDEM_FASES[indiceAtual] : ORDEM_FASES[indiceAtual + 1];
  if (!faseAlvo) {
    return { ok: false, erro: 'Este projeto já está na última fase (Execução).' };
  }

  const { data: form } = await supabase
    .from('forms')
    .select('id, nome')
    .eq('fase_alvo', faseAlvo)
    .eq('ativo', true)
    .maybeSingle();

  if (!form) return { ok: false, erro: `Nenhum formulário ativo para a fase "${faseAlvo}".` };

  const { data, error } = await supabase
    .from('links_publicos')
    .insert({
      form_id: form.id,
      secretaria_id: projeto.secretaria_id,
      projeto_id: projeto.id,
      descricao: tipo === 'atualizar' ? 'Atualização da fase atual' : `Avanço para ${faseAlvo}`,
    })
    .select('id, token')
    .single();

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'links_publicos',
    p_entidade_id: data.id,
    p_descricao: `Link ${tipo === 'atualizar' ? 'de atualização' : `de avanço (${faseAlvo})`} gerado para o projeto.`,
  });

  revalidatePath(`/admin/projetos/${projetoId}`);
  return { ok: true, dados: { id: data.id, token: data.token } };
}

/**
 * Envia o link de um formulário público por e-mail.
 *
 * Busca os dados do link (formulário, secretaria) e dispara o convite. Não
 * expõe o token na resposta — só confirma o envio. No modo teste do Resend, o
 * destinatário precisa ser o e-mail da própria conta Resend; a mensagem de erro
 * do Resend é repassada tal como veio.
 */
export async function enviarLinkPorEmail(
  linkId: string,
  email: string,
  nomeDestinatario?: string,
): Promise<ResultadoAcao> {
  await exigirAdmin();

  const parsed = z.string().email('E-mail inválido.').safeParse(email.trim());
  if (!parsed.success) return { ok: false, erro: 'E-mail inválido.' };

  const supabase = await criarClienteServidor();

  const { data: link } = await supabase
    .from('links_publicos')
    .select(
      'token, ativo, expira_em, descricao, projeto_id, forms(nome, fase_alvo), secretarias(nome, sigla), projetos(codigo, nome, fase)',
    )
    .eq('id', linkId)
    .single();

  if (!link) return { ok: false, erro: 'Link não encontrado.' };
  if (!link.ativo) return { ok: false, erro: 'Este link está revogado. Reative-o antes de enviar.' };

  // Deriva o contexto do e-mail a partir dos dados do link:
  //   sem projeto            -> novo cadastro
  //   fase do form == atual  -> atualização da fase corrente
  //   caso contrário         -> avanço de fase
  const faseAlvo = link.forms?.fase_alvo ?? null;
  const tipo: 'novo' | 'atualizar' | 'avancar' = !link.projeto_id
    ? 'novo'
    : faseAlvo && link.projetos?.fase === faseAlvo
      ? 'atualizar'
      : 'avancar';

  const { assunto, html, texto } = emailConviteLink({
    url: `${siteUrl}/f/${link.token}`,
    tipo,
    formNome: link.forms?.nome ?? 'Formulário',
    faseRotulo: faseAlvo ? ROTULO_FASE[faseAlvo] ?? faseAlvo : null,
    secretariaNome: link.secretarias
      ? `${link.secretarias.sigla} — ${link.secretarias.nome}`
      : '—',
    projeto: link.projetos ? { codigo: link.projetos.codigo, nome: link.projetos.nome } : null,
    destinatarioNome: nomeDestinatario?.trim() || undefined,
    descricao: link.descricao,
    expiraEm: link.expira_em ? formatarData(link.expira_em) : null,
  });

  const envio = await enviarEmail({ para: parsed.data, assunto, html, texto });
  if (!envio.ok) return { ok: false, erro: envio.erro };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'links_publicos',
    p_entidade_id: linkId,
    p_descricao: `Link enviado por e-mail para ${parsed.data}.`,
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
