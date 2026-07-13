'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor, criarClienteAdmin } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import { siteUrl } from '@/lib/env';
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
 * Cria o usuário no auth (exige service_role: auth.admin.createUser) e, em
 * seguida, promove/ajusta o profile. O trigger handle_new_user cria o profile
 * com role 'usuario'; qualquer role/secretaria/departamento é aplicado DEPOIS,
 * pelo client admin. Passar role em user_metadata é ignorado pelo trigger.
 */
export async function criarUsuario(
  entrada: EntradaCriarUsuario,
): Promise<ResultadoAcao<{ id: string }>> {
  await exigirAdmin();
  const parsed = criarSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const admin = criarClienteAdmin();

  // Sem senha explícita, geramos uma aleatória inutilizável: o usuário define a
  // sua pela redefinição de senha. email_confirm evita o e-mail de confirmação.
  const senhaFinal = parsed.data.senha !== '' ? parsed.data.senha : `${crypto.randomUUID()}Aa1!`;

  const { data: criado, error: erroAuth } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: senhaFinal,
    email_confirm: true,
    user_metadata: { nome_completo: parsed.data.nome_completo },
  });

  if (erroAuth || !criado.user) {
    const msg = erroAuth?.message ?? 'Não foi possível criar o usuário.';
    if (/already been registered|already registered|exists/i.test(msg)) {
      return { ok: false, erro: 'Já existe um usuário com este e-mail.', camposComErro: { email: 'E-mail já cadastrado.' } };
    }
    return { ok: false, erro: msg };
  }

  const { error: erroPerfil } = await admin
    .from('profiles')
    .update({
      nome_completo: parsed.data.nome_completo,
      cargo: parsed.data.cargo,
      telefone: parsed.data.telefone,
      role: parsed.data.role,
      secretaria_id: parsed.data.secretaria_id,
      departamento_id: parsed.data.departamento_id,
    })
    .eq('id', criado.user.id);

  if (erroPerfil) return { ok: false, erro: erroPerfil.message };

  // Auditoria pela sessão do admin (registrar_auditoria exige auth.uid()).
  const supabase = await criarClienteServidor();
  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'profiles',
    p_entidade_id: criado.user.id,
    p_descricao: `Usuário "${parsed.data.nome_completo}" (${parsed.data.email}) criado.`,
  });

  revalidatePath('/admin/usuarios');
  return { ok: true, dados: { id: criado.user.id } };
}

export async function atualizarUsuario(
  id: string,
  entrada: EntradaEditarUsuario,
): Promise<ResultadoAcao> {
  await exigirAdmin();
  const parsed = editarSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from('profiles')
    .update({
      nome_completo: parsed.data.nome_completo,
      cargo: parsed.data.cargo,
      telefone: parsed.data.telefone,
      role: parsed.data.role,
      secretaria_id: parsed.data.secretaria_id,
      departamento_id: parsed.data.departamento_id,
    })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Usuário não encontrado.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'profiles',
    p_entidade_id: id,
    p_descricao: `Usuário "${parsed.data.nome_completo}" atualizado.`,
  });

  revalidatePath('/admin/usuarios');
  return { ok: true, dados: undefined };
}

/** Bloquear = status 'bloqueado'. Nunca deletamos usuários. */
export async function alternarBloqueioUsuario(id: string, bloquear: boolean): Promise<ResultadoAcao> {
  const admin = await exigirAdmin();
  if (admin.id === id && bloquear) {
    return { ok: false, erro: 'Você não pode bloquear a própria conta.' };
  }

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from('profiles')
    .update({ status: bloquear ? 'bloqueado' : 'ativo' })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Usuário não encontrado.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'profiles',
    p_entidade_id: id,
    p_descricao: bloquear ? 'Usuário bloqueado.' : 'Usuário desbloqueado.',
  });

  revalidatePath('/admin/usuarios');
  return { ok: true, dados: undefined };
}

/**
 * Exclui o usuário definitivamente.
 *
 * Apaga a conta no auth; o profile some por cascata (FK on delete cascade).
 * Submissões e arquivos referenciam o autor com `on delete restrict` para
 * preservar o histórico: se o usuário tiver qualquer um deles, a exclusão é
 * barrada e orientamos a bloquear. Um admin não pode excluir a própria conta.
 */
export async function excluirUsuario(id: string): Promise<ResultadoAcao> {
  const admin = await exigirAdmin();
  if (admin.id === id) {
    return { ok: false, erro: 'Você não pode excluir a própria conta.' };
  }

  const clienteAdmin = criarClienteAdmin();

  try {
    const { data: perfil } = await clienteAdmin
      .from('profiles')
      .select('nome_completo, email')
      .eq('id', id)
      .maybeSingle();

    if (!perfil) return { ok: false, erro: 'Usuário não encontrado.' };

    // Registros que impedem a exclusão (FK on delete restrict).
    const [{ count: nSubmissoes }, { count: nArquivos }] = await Promise.all([
      clienteAdmin.from('submissions').select('id', { count: 'exact', head: true }).eq('created_by', id),
      clienteAdmin.from('arquivos').select('id', { count: 'exact', head: true }).eq('uploaded_by', id),
    ]);

    if ((nSubmissoes ?? 0) > 0 || (nArquivos ?? 0) > 0) {
      return {
        ok: false,
        erro:
          'Este usuário possui submissões ou arquivos vinculados e não pode ser excluído. ' +
          'Use "Bloquear" para revogar o acesso preservando o histórico.',
      };
    }

    const { error } = await clienteAdmin.auth.admin.deleteUser(id);
    if (error) {
      return { ok: false, erro: error.message || 'Não foi possível excluir o usuário.' };
    }

    const supabase = await criarClienteServidor();
    await supabase.rpc('registrar_auditoria', {
      p_acao: 'exclusao',
      p_entidade: 'profiles',
      p_entidade_id: id,
      p_descricao: `Usuário "${perfil.nome_completo ?? id}" (${perfil.email ?? '—'}) excluído.`,
    });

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
 * Optamos por resetPasswordForEmail em vez de generateLink: o link vai direto
 * ao usuário pelo provedor de e-mail e o administrador nunca manuseia o token
 * de recuperação. O destino é a mesma página /redefinir-senha do fluxo público.
 */
export async function enviarRedefinicaoSenha(email: string): Promise<ResultadoAcao> {
  await exigirAdmin();

  const parsed = z.string().email().safeParse(email);
  if (!parsed.success) return { ok: false, erro: 'E-mail inválido.' };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${siteUrl}/redefinir-senha`,
  });

  if (error) return { ok: false, erro: 'Não foi possível enviar o e-mail de redefinição.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'profiles',
    p_descricao: `Redefinição de senha enviada para ${parsed.data}.`,
  });

  return { ok: true, dados: undefined };
}
