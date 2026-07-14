'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { criarClienteServidor, criarClienteAdmin } from '@/lib/supabase/server';
import { exigirAdmin, exigirUsuario } from '@/lib/auth';
import { apenasDigitos, cnpjValido } from '@/lib/validadores';
import type { ResultadoAcao } from '@/app/actions/submissoes';

/** Vazio vira NULL: campo em branco não é string vazia no banco, é ausência. */
const textoOpcional = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => {
    const t = (v ?? '').toString().trim();
    return t === '' ? null : t;
  });

const emailOpcional = textoOpcional.refine(
  (v) => v === null || z.string().email().safeParse(v).success,
  'E-mail inválido.',
);

const secretariaSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.'),
  sigla: z.string().trim().min(1, 'Informe a sigla.'),
  descricao: textoOpcional,
  responsavel: textoOpcional,
  email: emailOpcional,
  telefone: textoOpcional,
  ativo: z.boolean().default(true),
});

const departamentoSchema = z.object({
  secretaria_id: z.string().uuid('Selecione a secretaria.'),
  nome: z.string().trim().min(1, 'Informe o nome.'),
  sigla: textoOpcional,
  descricao: textoOpcional,
  ativo: z.boolean().default(true),
});

const empresaSchema = z.object({
  razao_social: z.string().trim().min(1, 'Informe a razão social.'),
  nome_fantasia: textoOpcional,
  cnpj: z
    .string()
    .transform((v) => apenasDigitos(v))
    .refine((v) => cnpjValido(v), 'CNPJ inválido.'),
  email: emailOpcional,
  telefone: textoOpcional,
  endereco: textoOpcional,
  ativo: z.boolean().default(true),
});

/** Cadastro enxuto de empresa a partir do formulário (razão social, fantasia, CNPJ). */
const registroEmpresaSchema = z.object({
  razao_social: z.string().trim().min(1, 'Informe a razão social.'),
  nome_fantasia: textoOpcional,
  cnpj: z
    .string()
    .transform((v) => apenasDigitos(v))
    .refine((v) => cnpjValido(v), 'CNPJ inválido.'),
});

export type EntradaSecretaria = z.input<typeof secretariaSchema>;
export type EntradaDepartamento = z.input<typeof departamentoSchema>;
export type EntradaEmpresa = z.input<typeof empresaSchema>;
export type EntradaRegistroEmpresa = z.input<typeof registroEmpresaSchema>;

function erroValidacao(error: z.ZodError): ResultadoAcao<never> {
  const camposComErro: Record<string, string> = {};
  for (const issue of error.issues) {
    const chave = String(issue.path[0] ?? '');
    if (chave && !camposComErro[chave]) camposComErro[chave] = issue.message;
  }
  return { ok: false, erro: 'Verifique os campos destacados.', camposComErro };
}

// =============================================================================
// Secretarias
// =============================================================================
export async function criarSecretaria(entrada: EntradaSecretaria): Promise<ResultadoAcao<{ id: string }>> {
  await exigirAdmin();
  const parsed = secretariaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from('secretarias').insert(parsed.data).select('id').single();

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'secretarias',
    p_entidade_id: data.id,
    p_descricao: `Secretaria "${parsed.data.nome}" criada.`,
  });

  revalidatePath('/admin/secretarias');
  return { ok: true, dados: { id: data.id } };
}

export async function atualizarSecretaria(
  id: string,
  entrada: EntradaSecretaria,
): Promise<ResultadoAcao> {
  await exigirAdmin();
  const parsed = secretariaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from('secretarias')
    .update(parsed.data)
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Secretaria não encontrada.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'secretarias',
    p_entidade_id: id,
    p_descricao: `Secretaria "${parsed.data.nome}" atualizada.`,
  });

  revalidatePath('/admin/secretarias');
  return { ok: true, dados: undefined };
}

export async function alternarAtivoSecretaria(id: string, ativo: boolean): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('secretarias')
    .update({ ativo })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Secretaria não encontrada.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'secretarias',
    p_entidade_id: id,
    p_descricao: ativo ? 'Secretaria reativada.' : 'Secretaria desativada.',
  });

  revalidatePath('/admin/secretarias');
  return { ok: true, dados: undefined };
}

// =============================================================================
// Departamentos
// =============================================================================
export async function criarDepartamento(
  entrada: EntradaDepartamento,
): Promise<ResultadoAcao<{ id: string }>> {
  await exigirAdmin();
  const parsed = departamentoSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from('departamentos').insert(parsed.data).select('id').single();

  if (error) return { ok: false, erro: error.message };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'departamentos',
    p_entidade_id: data.id,
    p_descricao: `Departamento "${parsed.data.nome}" criado.`,
  });

  revalidatePath('/admin/departamentos');
  return { ok: true, dados: { id: data.id } };
}

export async function atualizarDepartamento(
  id: string,
  entrada: EntradaDepartamento,
): Promise<ResultadoAcao> {
  await exigirAdmin();
  const parsed = departamentoSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from('departamentos')
    .update(parsed.data)
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Departamento não encontrado.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'departamentos',
    p_entidade_id: id,
    p_descricao: `Departamento "${parsed.data.nome}" atualizado.`,
  });

  revalidatePath('/admin/departamentos');
  return { ok: true, dados: undefined };
}

export async function alternarAtivoDepartamento(id: string, ativo: boolean): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('departamentos')
    .update({ ativo })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Departamento não encontrado.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'departamentos',
    p_entidade_id: id,
    p_descricao: ativo ? 'Departamento reativado.' : 'Departamento desativado.',
  });

  revalidatePath('/admin/departamentos');
  return { ok: true, dados: undefined };
}

// =============================================================================
// Empresas
// =============================================================================

/**
 * Cadastra (ou reaproveita) uma empresa a partir do formulário. Disponível a
 * qualquer usuário autenticado — o insert é feito pelo cliente admin, após
 * validação. Unifica por CNPJ: se já existir, devolve a existente em vez de
 * duplicar. Assim o vínculo do formulário aponta sempre para o mesmo cadastro.
 */
export async function registrarEmpresa(
  entrada: EntradaRegistroEmpresa,
): Promise<ResultadoAcao<{ id: string; razao_social: string }>> {
  await exigirUsuario();
  const parsed = registroEmpresaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const admin = criarClienteAdmin();

  const { data: existente } = await admin
    .from('empresas')
    .select('id, razao_social')
    .eq('cnpj', parsed.data.cnpj)
    .maybeSingle();
  if (existente) return { ok: true, dados: existente };

  const { data, error } = await admin
    .from('empresas')
    .insert({
      razao_social: parsed.data.razao_social,
      nome_fantasia: parsed.data.nome_fantasia,
      cnpj: parsed.data.cnpj,
    })
    .select('id, razao_social')
    .single();

  if (error) {
    if (error.code === '23505') {
      const { data: dup } = await admin
        .from('empresas')
        .select('id, razao_social')
        .eq('cnpj', parsed.data.cnpj)
        .maybeSingle();
      if (dup) return { ok: true, dados: dup };
    }
    return { ok: false, erro: error.message };
  }

  const supabase = await criarClienteServidor();
  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'empresas',
    p_entidade_id: data.id,
    p_descricao: `Empresa "${data.razao_social}" cadastrada pelo formulário.`,
  });

  revalidatePath('/admin/empresas');
  return { ok: true, dados: data };
}

export async function criarEmpresa(entrada: EntradaEmpresa): Promise<ResultadoAcao<{ id: string }>> {
  await exigirAdmin();
  const parsed = empresaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.from('empresas').insert(parsed.data).select('id').single();

  if (error) {
    if (error.code === '23505') {
      return { ok: false, erro: 'Já existe uma empresa com este CNPJ.', camposComErro: { cnpj: 'CNPJ já cadastrado.' } };
    }
    return { ok: false, erro: error.message };
  }

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'criacao',
    p_entidade: 'empresas',
    p_entidade_id: data.id,
    p_descricao: `Empresa "${parsed.data.razao_social}" criada.`,
  });

  revalidatePath('/admin/empresas');
  return { ok: true, dados: { id: data.id } };
}

export async function atualizarEmpresa(id: string, entrada: EntradaEmpresa): Promise<ResultadoAcao> {
  await exigirAdmin();
  const parsed = empresaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from('empresas')
    .update(parsed.data)
    .eq('id', id)
    .select('id');

  if (error) {
    if (error.code === '23505') {
      return { ok: false, erro: 'Já existe uma empresa com este CNPJ.', camposComErro: { cnpj: 'CNPJ já cadastrado.' } };
    }
    return { ok: false, erro: error.message };
  }
  if (!data || data.length === 0) return { ok: false, erro: 'Empresa não encontrada.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'empresas',
    p_entidade_id: id,
    p_descricao: `Empresa "${parsed.data.razao_social}" atualizada.`,
  });

  revalidatePath('/admin/empresas');
  return { ok: true, dados: undefined };
}

export async function alternarAtivoEmpresa(id: string, ativo: boolean): Promise<ResultadoAcao> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  const { data, error } = await supabase
    .from('empresas')
    .update({ ativo })
    .eq('id', id)
    .select('id');

  if (error) return { ok: false, erro: error.message };
  if (!data || data.length === 0) return { ok: false, erro: 'Empresa não encontrada.' };

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'alteracao',
    p_entidade: 'empresas',
    p_entidade_id: id,
    p_descricao: ativo ? 'Empresa reativada.' : 'Empresa desativada.',
  });

  revalidatePath('/admin/empresas');
  return { ok: true, dados: undefined };
}
