'use server';

import { revalidatePath } from 'next/cache';
import { comUsuario, type Db } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { construirEsquema } from '@/lib/formularios/zod';
import { limparCamposOcultos } from '@/lib/formularios/condicional';
import { extrairVinculos, normalizarDados } from '@/lib/formularios/servidor';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

export type ResultadoAcao<T = void> =
  | { ok: true; dados: T }
  | { ok: false; erro: string; camposComErro?: Record<string, string> };

/**
 * Carrega o snapshot congelado da versão. É a fonte da verdade da validação.
 * Recebe o `db` da transação corrente — roda dentro do mesmo `comUsuario`
 * que a operação que o usa.
 */
async function carregarSchema(db: Db, formVersionId: string): Promise<SchemaFormulario | null> {
  const linha = await db.uma<{ schema_snapshot: unknown }>(
    'select schema_snapshot from public.form_versions where id = $1',
    [formVersionId],
  );

  if (!linha?.schema_snapshot) return null;
  return linha.schema_snapshot as SchemaFormulario;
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

  let resultado: ResultadoAcao<{ submissionId: string; percentual: number }>;
  try {
    resultado = await comUsuario(perfil.id, async (db) => {
      // Vínculo a projeto: um usuário comum só pode preencher projetos da própria
      // secretaria (o admin, qualquer um). Impede forjar o projeto_id de outra.
      if (entrada.projetoId && perfil.role !== 'admin') {
        const proj = await db.uma<{ secretaria_id: string | null }>(
          'select secretaria_id from public.projetos where id = $1',
          [entrada.projetoId],
        );
        if (!proj || proj.secretaria_id !== perfil.secretaria_id) {
          return { ok: false, erro: 'Você não tem acesso a este projeto.' };
        }
      }

      const schema = await carregarSchema(db, entrada.formVersionId);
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
        const atualizada = await db.uma<{ id: string; percentual_preenchimento: number }>(
          `update public.submissions
              set dados = $1::jsonb,
                  secretaria_id = $2,
                  empresa_id = $3,
                  bairro_id = $4,
                  projeto_id = $5
            where id = $6 and status = 'rascunho'
            returning id, percentual_preenchimento`,
          [
            JSON.stringify(dados),
            vinculos.secretaria_id,
            vinculos.empresa_id,
            vinculos.bairro_id,
            entrada.projetoId ?? null,
            entrada.submissionId,
          ],
        );

        if (!atualizada) {
          return { ok: false, erro: 'Rascunho não encontrado ou já enviado.' };
        }

        return {
          ok: true,
          dados: { submissionId: atualizada.id, percentual: atualizada.percentual_preenchimento },
        };
      }

      const criada = await db.uma<{ id: string; percentual_preenchimento: number }>(
        `insert into public.submissions
           (form_id, form_version_id, created_by, dados, projeto_id, secretaria_id, empresa_id, bairro_id)
         values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
         returning id, percentual_preenchimento`,
        [
          entrada.formId,
          entrada.formVersionId,
          perfil.id,
          JSON.stringify(dados),
          entrada.projetoId ?? null,
          vinculos.secretaria_id,
          vinculos.empresa_id,
          vinculos.bairro_id,
        ],
      );

      if (!criada) return { ok: false, erro: 'Não foi possível salvar o rascunho.' };

      return { ok: true, dados: { submissionId: criada.id, percentual: criada.percentual_preenchimento } };
    });
  } catch (e) {
    // Índice parcial submissions_um_rascunho_por_usuario_versao.
    if ((e as { code?: string }).code === '23505') {
      return { ok: false, erro: 'Você já possui um rascunho aberto para este formulário.' };
    }
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao salvar o rascunho.' };
  }

  if (resultado.ok) revalidatePath('/formularios');
  return resultado;
}

/**
 * Envia o rascunho.
 *
 * A validação é REFEITA aqui contra o snapshot. O Zod do cliente é conforto de
 * UX; quem decide é o servidor.
 */
export async function enviarSubmissao(submissionId: string): Promise<ResultadoAcao<{ protocolo: string }>> {
  const perfil = await exigirUsuario();

  let resultado: ResultadoAcao<{ protocolo: string }>;
  try {
    resultado = await comUsuario(perfil.id, async (db): Promise<ResultadoAcao<{ protocolo: string }>> => {
      const submissao = await db.uma<{
        id: string;
        form_version_id: string;
        dados: ValoresFormulario | null;
        status: string;
        protocolo: string;
      }>('select id, form_version_id, dados, status, protocolo from public.submissions where id = $1', [
        submissionId,
      ]);

      if (!submissao) return { ok: false, erro: 'Rascunho não encontrado.' };
      if (submissao.status !== 'rascunho') return { ok: false, erro: 'Este formulário já foi enviado.' };

      const schema = await carregarSchema(db, submissao.form_version_id);
      if (!schema) return { ok: false, erro: 'Versão de formulário indisponível.' };

      const campos = todosOsCampos(schema);
      const dados = limparCamposOcultos(campos, submissao.dados ?? {});

      const validacao = construirEsquema(schema).safeParse(dados);

      if (!validacao.success) {
        const camposComErro: Record<string, string> = {};
        for (const issue of validacao.error.issues) {
          const chave = String(issue.path[0] ?? '');
          if (chave && !camposComErro[chave]) camposComErro[chave] = issue.message;
        }
        return {
          ok: false,
          erro: 'Existem campos obrigatórios não preenchidos.',
          camposComErro,
        };
      }

      const enviada = await db.uma<{ protocolo: string }>(
        `update public.submissions
            set status = 'enviado', submitted_at = now()
          where id = $1 and status = 'rascunho'
          returning protocolo`,
        [submissionId],
      );

      if (!enviada) return { ok: false, erro: 'Não foi possível enviar. Recarregue a página.' };

      await db.exec("select public.registrar_auditoria('criacao', 'submissions', $1, $2)", [
        submissionId,
        `Formulário enviado (protocolo ${enviada.protocolo}).`,
      ]);

      return { ok: true, dados: { protocolo: enviada.protocolo } };
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao enviar o formulário.' };
  }

  if (resultado.ok) {
    revalidatePath('/formularios');
    revalidatePath('/minhas-submissoes');
  }

  return resultado;
}

export async function excluirRascunho(submissionId: string): Promise<ResultadoAcao> {
  const perfil = await exigirUsuario();

  // DELETE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
  const afetadas = await comUsuario(perfil.id, (db) =>
    db.exec("delete from public.submissions where id = $1 and status = 'rascunho'", [submissionId]),
  );

  if (afetadas === 0) return { ok: false, erro: 'Rascunho não encontrado.' };

  revalidatePath('/formularios');
  revalidatePath('/minhas-submissoes');
  return { ok: true, dados: undefined };
}
