'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comUsuario } from '@/lib/db';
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
  const perfil = await exigirAdmin();

  const parsed = criarSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0].message };

  let link: { id: string; token: string } | null;
  try {
    link = await comUsuario(perfil.id, async (db) => {
      // O token é gerado pelo DEFAULT da coluna (16 bytes aleatórios em hex).
      // Gerá-lo no servidor Node não traria benefício e abriria espaço para erro.
      const criado = await db.uma<{ id: string; token: string }>(
        `insert into public.links_publicos (form_id, secretaria_id, descricao, expira_em, max_usos)
         values ($1, $2, $3, $4, $5)
         returning id, token`,
        [
          parsed.data.form_id,
          parsed.data.secretaria_id,
          parsed.data.descricao || null,
          parsed.data.expira_em || null,
          parsed.data.max_usos ?? null,
        ],
      );

      if (!criado) return null;

      await db.exec(
        "select public.registrar_auditoria('criacao', 'links_publicos', $1, 'Link público criado.')",
        [criado.id],
      );

      return criado;
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar o link.' };
  }

  if (!link) return { ok: false, erro: 'Não foi possível criar o link.' };

  revalidatePath('/admin/links');
  return { ok: true, dados: { id: link.id, token: link.token } };
}

/**
 * Revogar é definitivo por design: o token continua na tabela (para o histórico
 * das submissões que o usaram) mas para de funcionar imediatamente.
 */
export async function alternarLinkPublico(id: string, ativo: boolean): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
  const afetadas = await comUsuario(perfil.id, async (db) => {
    const n = await db.exec('update public.links_publicos set ativo = $1 where id = $2', [ativo, id]);
    if (n === 0) return 0;

    await db.exec("select public.registrar_auditoria('alteracao', 'links_publicos', $1, $2)", [
      id,
      ativo ? 'Link reativado.' : 'Link revogado.',
    ]);

    return n;
  });

  if (afetadas === 0) return { ok: false, erro: 'Link não encontrado.' };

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
  const perfil = await exigirAdmin();

  let resultado: ResultadoAcao<{ id: string; token: string }>;
  try {
    resultado = await comUsuario(perfil.id, async (db) => {
      const projeto = await db.uma<{ id: string; secretaria_id: string | null; fase: string }>(
        'select id, secretaria_id, fase from public.projetos where id = $1',
        [projetoId],
      );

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

      const form = await db.uma<{ id: string; nome: string }>(
        'select id, nome from public.forms where fase_alvo = $1 and ativo',
        [faseAlvo],
      );

      if (!form) return { ok: false, erro: `Nenhum formulário ativo para a fase "${faseAlvo}".` };

      // O token vem do DEFAULT da coluna, como em criarLinkPublico.
      const link = await db.uma<{ id: string; token: string }>(
        `insert into public.links_publicos (form_id, secretaria_id, projeto_id, descricao)
         values ($1, $2, $3, $4)
         returning id, token`,
        [
          form.id,
          projeto.secretaria_id,
          projeto.id,
          tipo === 'atualizar' ? 'Atualização da fase atual' : `Avanço para ${faseAlvo}`,
        ],
      );

      if (!link) return { ok: false, erro: 'Não foi possível criar o link.' };

      await db.exec("select public.registrar_auditoria('criacao', 'links_publicos', $1, $2)", [
        link.id,
        `Link ${tipo === 'atualizar' ? 'de atualização' : `de avanço (${faseAlvo})`} gerado para o projeto.`,
      ]);

      return { ok: true, dados: { id: link.id, token: link.token } };
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar o link.' };
  }

  if (!resultado.ok) return resultado;

  revalidatePath(`/admin/projetos/${projetoId}`);
  return resultado;
}

/** Linha do link com os dados agregados de formulário, secretaria e projeto. */
type LinhaLinkEmail = {
  token: string;
  ativo: boolean;
  expira_em: string | null;
  descricao: string | null;
  projeto_id: string | null;
  forms: { nome: string; fase_alvo: string | null } | null;
  secretarias: { nome: string; sigla: string } | null;
  projetos: { codigo: string; nome: string; fase: string } | null;
};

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
  const perfil = await exigirAdmin();

  const parsed = z.string().email('E-mail inválido.').safeParse(email.trim());
  if (!parsed.success) return { ok: false, erro: 'E-mail inválido.' };

  const link = await comUsuario(perfil.id, (db) =>
    db.uma<LinhaLinkEmail>(
      `select l.token, l.ativo, l.expira_em, l.descricao, l.projeto_id,
              case when f.id is null then null
                   else json_build_object('nome', f.nome, 'fase_alvo', f.fase_alvo) end as forms,
              case when s.id is null then null
                   else json_build_object('nome', s.nome, 'sigla', s.sigla) end as secretarias,
              case when p.id is null then null
                   else json_build_object('codigo', p.codigo, 'nome', p.nome, 'fase', p.fase) end as projetos
         from public.links_publicos l
         left join public.forms f on f.id = l.form_id
         left join public.secretarias s on s.id = l.secretaria_id
         left join public.projetos p on p.id = l.projeto_id
        where l.id = $1`,
      [linkId],
    ),
  );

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

  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('alteracao', 'links_publicos', $1, $2)", [
      linkId,
      `Link enviado por e-mail para ${parsed.data}.`,
    ]),
  );

  revalidatePath('/admin/links');
  return { ok: true, dados: undefined };
}

export async function aprovarSubmissao(id: string): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  try {
    // A função no banco valida o estado e lança exceção com a mensagem de
    // negócio; a auditoria só entra se a aprovação passar (mesma transação).
    await comUsuario(perfil.id, async (db) => {
      await db.exec('select public.aprovar_submissao($1)', [id]);
      await db.exec(
        "select public.registrar_auditoria('alteracao', 'submissions', $1, 'Submissão aprovada e incorporada ao painel.')",
        [id],
      );
    });
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : 'Falha ao aprovar a submissão.';
    return { ok: false, erro: mensagem.replace(/^.*?:\s*/, '') };
  }

  revalidatePath('/admin/submissoes');
  revalidatePath('/admin/projetos');
  revalidatePath('/admin');
  return { ok: true, dados: undefined };
}

export async function devolverSubmissao(id: string, motivo: string): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  if (!motivo.trim()) return { ok: false, erro: 'Informe o motivo da devolução.' };

  try {
    await comUsuario(perfil.id, async (db) => {
      await db.exec('select public.devolver_submissao($1, $2)', [id, motivo.trim()]);
      await db.exec("select public.registrar_auditoria('alteracao', 'submissions', $1, $2)", [
        id,
        `Submissão devolvida: ${motivo.trim()}`,
      ]);
    });
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : 'Falha ao devolver a submissão.';
    return { ok: false, erro: mensagem.replace(/^.*?:\s*/, '') };
  }

  revalidatePath('/admin/submissoes');
  return { ok: true, dados: undefined };
}
