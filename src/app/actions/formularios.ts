'use server';

import { revalidatePath } from 'next/cache';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import type { ResultadoAcao } from './submissoes';

/** Colunas de form_fields necessárias para clonar um campo em outra versão. */
type CampoClonavel = {
  id: string;
  ordem: number;
  chave: string;
  label: string;
  tipo: string;
  obrigatorio: boolean;
  placeholder: string | null;
  ajuda: string | null;
  config: unknown;
  condicional: unknown;
  mapeia_projeto: string | null;
  largura: string;
};

/**
 * Abre um novo rascunho clonando a versão publicada.
 *
 * A versão publicada é imutável (triggers `form_versions_imutavel` e
 * `form_sections_imutavel`), então editar um formulário significa,
 * necessariamente, criar a próxima versão.
 */
export async function criarRascunhoVersao(formId: string): Promise<ResultadoAcao<{ versaoId: string }>> {
  const perfil = await exigirAdmin();

  let resultado: ResultadoAcao<{ versaoId: string; jaExistia: boolean }>;
  try {
    // Toda a clonagem (versão + seções + campos + opções) roda numa única
    // transação: ou o rascunho nasce completo, ou não nasce.
    resultado = await comUsuario(perfil.id, async (db) => {
      const existente = await db.uma<{ id: string }>(
        "select id from public.form_versions where form_id = $1 and status = 'rascunho'",
        [formId],
      );

      if (existente) return { ok: true, dados: { versaoId: existente.id, jaExistia: true } };

      const publicada = await db.uma<{ id: string; versao: number }>(
        "select id, versao from public.form_versions where form_id = $1 and status = 'publicada'",
        [formId],
      );

      if (!publicada) return { ok: false, erro: 'Nenhuma versão publicada para clonar.' };

      const nova = await db.uma<{ id: string }>(
        "insert into public.form_versions (form_id, versao, status) values ($1, $2, 'rascunho') returning id",
        [formId, publicada.versao + 1],
      );

      if (!nova) return { ok: false, erro: 'Não foi possível criar o rascunho.' };

      // Clona seções, campos e opções da versão publicada para o novo rascunho.
      const secoes = await db.todas<{ id: string; ordem: number; titulo: string; descricao: string | null }>(
        'select id, ordem, titulo, descricao from public.form_sections where form_version_id = $1 order by ordem',
        [publicada.id],
      );

      for (const secao of secoes) {
        const novaSecao = await db.uma<{ id: string }>(
          `insert into public.form_sections (form_version_id, ordem, titulo, descricao)
           values ($1, $2, $3, $4)
           returning id`,
          [nova.id, secao.ordem, secao.titulo, secao.descricao],
        );

        if (!novaSecao) continue;

        const campos = await db.todas<CampoClonavel>(
          `select id, ordem, chave, label, tipo, obrigatorio, placeholder, ajuda,
                  config, condicional, mapeia_projeto, largura
             from public.form_fields
            where form_section_id = $1
            order by ordem`,
          [secao.id],
        );

        for (const campo of campos) {
          const novoCampo = await db.uma<{ id: string }>(
            `insert into public.form_fields
               (form_section_id, form_version_id, ordem, chave, label, tipo, obrigatorio,
                placeholder, ajuda, config, condicional, mapeia_projeto, largura)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13)
             returning id`,
            [
              novaSecao.id,
              nova.id,
              campo.ordem,
              campo.chave,
              campo.label,
              campo.tipo,
              campo.obrigatorio,
              campo.placeholder,
              campo.ajuda,
              JSON.stringify(campo.config ?? {}),
              campo.condicional == null ? null : JSON.stringify(campo.condicional),
              campo.mapeia_projeto,
              campo.largura,
            ],
          );

          if (!novoCampo) continue;

          const opcoes = await db.todas<{
            ordem: number;
            valor: string;
            rotulo: string;
            permite_texto_livre: boolean;
          }>(
            `select ordem, valor, rotulo, permite_texto_livre
               from public.form_field_options
              where form_field_id = $1
              order by ordem`,
            [campo.id],
          );

          for (const opcao of opcoes) {
            await db.exec(
              `insert into public.form_field_options (form_field_id, ordem, valor, rotulo, permite_texto_livre)
               values ($1, $2, $3, $4, $5)`,
              [novoCampo.id, opcao.ordem, opcao.valor, opcao.rotulo, opcao.permite_texto_livre],
            );
          }
        }
      }

      return { ok: true, dados: { versaoId: nova.id, jaExistia: false } };
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar o rascunho.' };
  }

  if (!resultado.ok) return resultado;
  if (resultado.dados.jaExistia) return { ok: true, dados: { versaoId: resultado.dados.versaoId } };

  revalidatePath('/admin/formularios');
  return { ok: true, dados: { versaoId: resultado.dados.versaoId } };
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
  const perfil = await exigirAdmin();

  let proximoRascunho: string | null;
  try {
    proximoRascunho = await comUsuario(perfil.id, async (db) => {
      const id = await db.valor<string>('select public.publicar_versao_formulario($1, $2)', [
        versaoId,
        changelog || null,
      ]);

      await db.exec("select public.registrar_auditoria('publicacao', 'form_versions', $1, $2)", [
        versaoId,
        `Versão publicada. ${changelog}`.trim(),
      ]);

      return id;
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao publicar a versão.' };
  }

  if (!proximoRascunho) return { ok: false, erro: 'Falha ao publicar a versão.' };

  revalidatePath('/admin/formularios');
  revalidatePath('/formularios');

  return { ok: true, dados: { proximoRascunho } };
}

export async function alternarAtivoFormulario(formId: string, ativo: boolean): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
  const afetadas = await comUsuario(perfil.id, (db) =>
    db.exec('update public.forms set ativo = $1 where id = $2', [ativo, formId]),
  );

  if (afetadas === 0) return { ok: false, erro: 'Formulário não encontrado.' };

  revalidatePath('/admin/formularios');
  revalidatePath('/formularios');
  return { ok: true, dados: undefined };
}
