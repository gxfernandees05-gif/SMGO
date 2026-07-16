'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comServico, comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import { gerarHashSenha } from '@/lib/auth/senha';
import { invalidarSessoesDoUsuario } from '@/lib/auth/sessao';
import { solicitarRedefinicaoPara } from '@/lib/auth/redefinicao';
import type { ResultadoAcao } from '@/app/actions/submissoes';

const textoOpcional = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => {
    const t = (v ?? '').toString().trim();
    return t === '' ? null : t;
  });

/** Vazio vira NULL; caso contrário exige UUID (referência a secretaria/departamento). */
const uuidOpcional = textoOpcional.refine(
  (v) => v === null || z.string().uuid().safeParse(v).success,
  'Valor inválido.',
);

const criarSchema = z.object({
  email: z.string().trim().email('E-mail inválido.'),
  nome_completo: z.string().trim().min(1, 'Informe o nome completo.'),
  cargo: textoOpcional.optional(),
  telefone: textoOpcional.optional(),
  role: z.enum(['admin', 'usuario']),
  secretaria_id: uuidOpcional,
  departamento_id: uuidOpcional.optional(),
  senha: z
    .union([z.string(), z.undefined(), z.null()])
    .transform((v) => (v ?? '').toString())
    .refine((v) => v === '' || v.length >= 8, 'A senha deve ter ao menos 8 caracteres.'),
});

const editarSchema = z.object({
  nome_completo: z.string().trim().min(1, 'Informe o nome completo.'),
  cargo: textoOpcional.optional(),
  telefone: textoOpcional.optional(),
  role: z.enum(['admin', 'usuario']),
  secretaria_id: uuidOpcional,
  departamento_id: uuidOpcional.optional(),
});

export type EntradaCriarUsuario = z.input<typeof criarSchema>;
export type EntradaEditarUsuario = z.input<typeof editarSchema>;

function erroValidacao(error: z.ZodError): ResultadoAcao<never> {
  const camposComErro: Record<string, string> = {};
  for (const issue of error.issues) {
    const chave = String(issue.path[0] ?? '');
    if (chave && !camposComErro[chave]) camposComErro[chave] = issue.message;
  }
  return { ok: false, erro: 'Verifique os campos destacados.', camposComErro };
}

/**
 * Cria o usuário no auth (exige service_role) e, em seguida, promove/ajusta o
 * profile. O trigger handle_new_user cria o profile com role 'usuario';
 * qualquer role/secretaria/departamento é aplicado DEPOIS, na mesma transação
 * service_role — com auth.uid() nulo, o trigger profiles_protege_campos_sensiveis
 * libera a alteração (é a saída deliberada para este caminho). Passar role em
 * user_metadata é ignorado pelo trigger.
 */
export async function criarUsuario(
  entrada: EntradaCriarUsuario,
): Promise<ResultadoAcao<{ id: string }>> {
  const perfil = await exigirAdmin();
  const parsed = criarSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  // Sem senha explícita, geramos uma aleatória inutilizável: o usuário define a
  // sua pela redefinição de senha.
  const senhaFinal = parsed.data.senha !== '' ? parsed.data.senha : `${crypto.randomUUID()}Aa1!`;
  const hashSenha = await gerarHashSenha(senhaFinal);

  let id: string;
  try {
    id = await comServico(async (db) => {
      const criado = await db.uma<{ id: string }>(
        `insert into auth.users
           (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
         values
           (gen_random_uuid(), $1, $2, now(), $3::jsonb, now(), now())
         returning id`,
        [
          parsed.data.email,
          hashSenha,
          JSON.stringify({ nome_completo: parsed.data.nome_completo }),
        ],
      );
      if (!criado) throw new Error('Não foi possível criar o usuário.');

      await db.exec(
        `update public.profiles
            set nome_completo   = $2,
                cargo           = $3,
                telefone        = $4,
                role            = $5,
                secretaria_id   = $6,
                departamento_id = $7
          where id = $1`,
        [
          criado.id,
          parsed.data.nome_completo,
          parsed.data.cargo,
          parsed.data.telefone,
          parsed.data.role,
          parsed.data.secretaria_id,
          parsed.data.departamento_id,
        ],
      );

      return criado.id;
    });
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return {
        ok: false,
        erro: 'Já existe um usuário com este e-mail.',
        camposComErro: { email: 'E-mail já cadastrado.' },
      };
    }
    return {
      ok: false,
      erro: e instanceof Error ? e.message : 'Não foi possível criar o usuário.',
    };
  }

  // Auditoria pela sessão do admin (registrar_auditoria exige auth.uid()).
  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('criacao', 'profiles', $1, $2)", [
      id,
      `Usuário "${parsed.data.nome_completo}" (${parsed.data.email}) criado.`,
    ]),
  );

  revalidatePath('/admin/usuarios');
  return { ok: true, dados: { id } };
}

export async function atualizarUsuario(
  id: string,
  entrada: EntradaEditarUsuario,
): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();
  const parsed = editarSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec(
        `update public.profiles
            set nome_completo   = $2,
                cargo           = $3,
                telefone        = $4,
                role            = $5,
                secretaria_id   = $6,
                departamento_id = $7
          where id = $1`,
        [
          id,
          parsed.data.nome_completo,
          parsed.data.cargo,
          parsed.data.telefone,
          parsed.data.role,
          parsed.data.secretaria_id,
          parsed.data.departamento_id,
        ],
      );
      if (n === 0) return 0;

      await db.exec("select public.registrar_auditoria('alteracao', 'profiles', $1, $2)", [
        id,
        `Usuário "${parsed.data.nome_completo}" atualizado.`,
      ]);
      return n;
    });

    if (afetadas === 0) return { ok: false, erro: 'Usuário não encontrado.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao atualizar o usuário.' };
  }

  revalidatePath('/admin/usuarios');
  return { ok: true, dados: undefined };
}

/** Bloquear = status 'bloqueado'. Nunca deletamos usuários. */
export async function alternarBloqueioUsuario(id: string, bloquear: boolean): Promise<ResultadoAcao> {
  const admin = await exigirAdmin();
  if (admin.id === id && bloquear) {
    return { ok: false, erro: 'Você não pode bloquear a própria conta.' };
  }

  try {
    const afetadas = await comUsuario(admin.id, async (db) => {
      const n = await db.exec('update public.profiles set status = $2 where id = $1', [
        id,
        bloquear ? 'bloqueado' : 'ativo',
      ]);
      if (n === 0) return 0;

      await db.exec("select public.registrar_auditoria('alteracao', 'profiles', $1, $2)", [
        id,
        bloquear ? 'Usuário bloqueado.' : 'Usuário desbloqueado.',
      ]);
      return n;
    });

    if (afetadas === 0) return { ok: false, erro: 'Usuário não encontrado.' };

    // Revogação imediata: sem isto o bloqueado continuaria logado até a
    // sessão expirar, mesmo com o status já trocado.
    if (bloquear) await invalidarSessoesDoUsuario(id);
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao alterar o usuário.' };
  }

  revalidatePath('/admin/usuarios');
  return { ok: true, dados: undefined };
}

/**
 * Exclui o usuário definitivamente.
 *
 * Apaga a conta em auth.users; o profile some por cascata (FK on delete cascade).
 * Submissões e arquivos referenciam o autor com `on delete restrict` para
 * preservar o histórico: se o usuário tiver qualquer um deles, a exclusão é
 * barrada e orientamos a bloquear. Um admin não pode excluir a própria conta.
 */
export async function excluirUsuario(id: string): Promise<ResultadoAcao> {
  const admin = await exigirAdmin();
  if (admin.id === id) {
    return { ok: false, erro: 'Você não pode excluir a própria conta.' };
  }

  try {
    const info = await comServico(async (db) => {
      const perfil = await db.uma<{ nome_completo: string | null; email: string | null }>(
        'select nome_completo, email from public.profiles where id = $1',
        [id],
      );
      if (!perfil) return null;

      // Registros que impedem a exclusão (FK on delete restrict).
      const nSubmissoes = await db.valor<number>(
        'select count(*)::int from public.submissions where created_by = $1',
        [id],
      );
      const nArquivos = await db.valor<number>(
        'select count(*)::int from public.arquivos where uploaded_by = $1',
        [id],
      );

      return { perfil, nSubmissoes: nSubmissoes ?? 0, nArquivos: nArquivos ?? 0 };
    });

    if (!info) return { ok: false, erro: 'Usuário não encontrado.' };

    if (info.nSubmissoes > 0 || info.nArquivos > 0) {
      return {
        ok: false,
        erro:
          'Este usuário possui submissões ou arquivos vinculados e não pode ser excluído. ' +
          'Use "Bloquear" para revogar o acesso preservando o histórico.',
      };
    }

    // Sessões morrem antes da conta: revogação imediata do acesso.
    await invalidarSessoesDoUsuario(id);
    await comServico((db) => db.exec('delete from auth.users where id = $1', [id]));

    await comUsuario(admin.id, (db) =>
      db.exec("select public.registrar_auditoria('exclusao', 'profiles', $1, $2)", [
        id,
        `Usuário "${info.perfil.nome_completo ?? id}" (${info.perfil.email ?? '—'}) excluído.`,
      ]),
    );

    revalidatePath('/admin/usuarios');
    return { ok: true, dados: undefined };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Falha ao excluir o usuário.';
    return { ok: false, erro: msg };
  }
}

/**
 * Envia o e-mail de redefinição de senha (fluxo de recuperação padrão).
 *
 * Usamos o mesmo fluxo público de recuperação: o link vai direto ao usuário
 * pelo provedor de e-mail e o administrador nunca manuseia o token de
 * recuperação. O destino é a mesma página /redefinir-senha do fluxo público.
 */
export async function enviarRedefinicaoSenha(email: string): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  const parsed = z.string().email().safeParse(email);
  if (!parsed.success) return { ok: false, erro: 'E-mail inválido.' };

  try {
    await solicitarRedefinicaoPara(parsed.data);
  } catch {
    return { ok: false, erro: 'Não foi possível enviar o e-mail de redefinição.' };
  }

  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('alteracao', 'profiles', null, $1)", [
      `Redefinição de senha enviada para ${parsed.data}.`,
    ]),
  );

  return { ok: true, dados: undefined };
}
