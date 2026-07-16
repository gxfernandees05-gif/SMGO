'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { comServico, comUsuario } from '@/lib/db';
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
  const perfil = await exigirAdmin();
  const parsed = secretariaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  let id: string;
  try {
    id = await comUsuario(perfil.id, async (db) => {
      const linha = await db.uma<{ id: string }>(
        `insert into public.secretarias (nome, sigla, descricao, responsavel, email, telefone, ativo)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning id`,
        [d.nome, d.sigla, d.descricao, d.responsavel, d.email, d.telefone, d.ativo],
      );
      if (!linha) throw new Error('Não foi possível criar a secretaria.');
      await db.exec("select public.registrar_auditoria('criacao', 'secretarias', $1, $2)", [
        linha.id,
        `Secretaria "${d.nome}" criada.`,
      ]);
      return linha.id;
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar a secretaria.' };
  }

  revalidatePath('/admin/secretarias');
  return { ok: true, dados: { id } };
}

export async function atualizarSecretaria(
  id: string,
  entrada: EntradaSecretaria,
): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();
  const parsed = secretariaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec(
        `update public.secretarias
            set nome = $1, sigla = $2, descricao = $3, responsavel = $4, email = $5, telefone = $6, ativo = $7
          where id = $8`,
        [d.nome, d.sigla, d.descricao, d.responsavel, d.email, d.telefone, d.ativo, id],
      );
      if (n > 0) {
        await db.exec("select public.registrar_auditoria('alteracao', 'secretarias', $1, $2)", [
          id,
          `Secretaria "${d.nome}" atualizada.`,
        ]);
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Secretaria não encontrada.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao atualizar a secretaria.' };
  }

  revalidatePath('/admin/secretarias');
  return { ok: true, dados: undefined };
}

export async function alternarAtivoSecretaria(id: string, ativo: boolean): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec('update public.secretarias set ativo = $1 where id = $2', [ativo, id]);
      if (n > 0) {
        await db.exec("select public.registrar_auditoria('alteracao', 'secretarias', $1, $2)", [
          id,
          ativo ? 'Secretaria reativada.' : 'Secretaria desativada.',
        ]);
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Secretaria não encontrada.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao alterar a secretaria.' };
  }

  revalidatePath('/admin/secretarias');
  return { ok: true, dados: undefined };
}

// =============================================================================
// Departamentos
// =============================================================================
export async function criarDepartamento(
  entrada: EntradaDepartamento,
): Promise<ResultadoAcao<{ id: string }>> {
  const perfil = await exigirAdmin();
  const parsed = departamentoSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  let id: string;
  try {
    id = await comUsuario(perfil.id, async (db) => {
      const linha = await db.uma<{ id: string }>(
        `insert into public.departamentos (secretaria_id, nome, sigla, descricao, ativo)
         values ($1, $2, $3, $4, $5)
         returning id`,
        [d.secretaria_id, d.nome, d.sigla, d.descricao, d.ativo],
      );
      if (!linha) throw new Error('Não foi possível criar o departamento.');
      await db.exec("select public.registrar_auditoria('criacao', 'departamentos', $1, $2)", [
        linha.id,
        `Departamento "${d.nome}" criado.`,
      ]);
      return linha.id;
    });
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar o departamento.' };
  }

  revalidatePath('/admin/departamentos');
  return { ok: true, dados: { id } };
}

export async function atualizarDepartamento(
  id: string,
  entrada: EntradaDepartamento,
): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();
  const parsed = departamentoSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec(
        `update public.departamentos
            set secretaria_id = $1, nome = $2, sigla = $3, descricao = $4, ativo = $5
          where id = $6`,
        [d.secretaria_id, d.nome, d.sigla, d.descricao, d.ativo, id],
      );
      if (n > 0) {
        await db.exec("select public.registrar_auditoria('alteracao', 'departamentos', $1, $2)", [
          id,
          `Departamento "${d.nome}" atualizado.`,
        ]);
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Departamento não encontrado.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao atualizar o departamento.' };
  }

  revalidatePath('/admin/departamentos');
  return { ok: true, dados: undefined };
}

export async function alternarAtivoDepartamento(id: string, ativo: boolean): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec('update public.departamentos set ativo = $1 where id = $2', [ativo, id]);
      if (n > 0) {
        await db.exec("select public.registrar_auditoria('alteracao', 'departamentos', $1, $2)", [
          id,
          ativo ? 'Departamento reativado.' : 'Departamento desativado.',
        ]);
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Departamento não encontrado.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao alterar o departamento.' };
  }

  revalidatePath('/admin/departamentos');
  return { ok: true, dados: undefined };
}

// =============================================================================
// Empresas
// =============================================================================

/**
 * Cadastra (ou reaproveita) uma empresa a partir do formulário. Disponível a
 * qualquer usuário autenticado — o insert roda via `comServico` (sem RLS),
 * após validação. Unifica por CNPJ: se já existir, devolve a existente em vez
 * de duplicar. Assim o vínculo do formulário aponta sempre para o mesmo cadastro.
 */
export async function registrarEmpresa(
  entrada: EntradaRegistroEmpresa,
): Promise<ResultadoAcao<{ id: string; razao_social: string }>> {
  const perfil = await exigirUsuario();
  const parsed = registroEmpresaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  type EmpresaMin = { id: string; razao_social: string };

  let criada: EmpresaMin;
  try {
    const resultado = await comServico(async (db) => {
      const existente = await db.uma<EmpresaMin>(
        'select id, razao_social from public.empresas where cnpj = $1',
        [d.cnpj],
      );
      if (existente) return { empresa: existente, nova: false };

      const inserida = await db.uma<EmpresaMin>(
        `insert into public.empresas (razao_social, nome_fantasia, cnpj)
         values ($1, $2, $3)
         returning id, razao_social`,
        [d.razao_social, d.nome_fantasia, d.cnpj],
      );
      if (!inserida) throw new Error('Não foi possível cadastrar a empresa.');
      return { empresa: inserida, nova: true };
    });

    if (!resultado.nova) return { ok: true, dados: resultado.empresa };
    criada = resultado.empresa;
  } catch (e) {
    // Corrida entre a consulta e o insert: outra requisição cadastrou o mesmo
    // CNPJ primeiro. Reaproveitamos o cadastro dela em vez de falhar.
    if ((e as { code?: string }).code === '23505') {
      const dup = await comServico((db) =>
        db.uma<EmpresaMin>('select id, razao_social from public.empresas where cnpj = $1', [d.cnpj]),
      );
      if (dup) return { ok: true, dados: dup };
    }
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao cadastrar a empresa.' };
  }

  // Auditoria como o usuário autenticado (registrar_auditoria lê auth.uid()).
  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('criacao', 'empresas', $1, $2)", [
      criada.id,
      `Empresa "${criada.razao_social}" cadastrada pelo formulário.`,
    ]),
  );

  revalidatePath('/admin/empresas');
  return { ok: true, dados: criada };
}

export async function criarEmpresa(entrada: EntradaEmpresa): Promise<ResultadoAcao<{ id: string }>> {
  const perfil = await exigirAdmin();
  const parsed = empresaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  let id: string;
  try {
    id = await comUsuario(perfil.id, async (db) => {
      const linha = await db.uma<{ id: string }>(
        `insert into public.empresas (razao_social, nome_fantasia, cnpj, email, telefone, endereco, ativo)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning id`,
        [d.razao_social, d.nome_fantasia, d.cnpj, d.email, d.telefone, d.endereco, d.ativo],
      );
      if (!linha) throw new Error('Não foi possível criar a empresa.');
      await db.exec("select public.registrar_auditoria('criacao', 'empresas', $1, $2)", [
        linha.id,
        `Empresa "${d.razao_social}" criada.`,
      ]);
      return linha.id;
    });
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return { ok: false, erro: 'Já existe uma empresa com este CNPJ.', camposComErro: { cnpj: 'CNPJ já cadastrado.' } };
    }
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao criar a empresa.' };
  }

  revalidatePath('/admin/empresas');
  return { ok: true, dados: { id } };
}

export async function atualizarEmpresa(id: string, entrada: EntradaEmpresa): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();
  const parsed = empresaSchema.safeParse(entrada);
  if (!parsed.success) return erroValidacao(parsed.error);
  const d = parsed.data;

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec(
        `update public.empresas
            set razao_social = $1, nome_fantasia = $2, cnpj = $3, email = $4, telefone = $5, endereco = $6, ativo = $7
          where id = $8`,
        [d.razao_social, d.nome_fantasia, d.cnpj, d.email, d.telefone, d.endereco, d.ativo, id],
      );
      if (n > 0) {
        await db.exec("select public.registrar_auditoria('alteracao', 'empresas', $1, $2)", [
          id,
          `Empresa "${d.razao_social}" atualizada.`,
        ]);
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Empresa não encontrada.' };
  } catch (e) {
    if ((e as { code?: string }).code === '23505') {
      return { ok: false, erro: 'Já existe uma empresa com este CNPJ.', camposComErro: { cnpj: 'CNPJ já cadastrado.' } };
    }
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao atualizar a empresa.' };
  }

  revalidatePath('/admin/empresas');
  return { ok: true, dados: undefined };
}

export async function alternarAtivoEmpresa(id: string, ativo: boolean): Promise<ResultadoAcao> {
  const perfil = await exigirAdmin();

  try {
    // UPDATE barrado pelo RLS não lança erro: afeta 0 linhas. Checar sempre.
    const afetadas = await comUsuario(perfil.id, async (db) => {
      const n = await db.exec('update public.empresas set ativo = $1 where id = $2', [ativo, id]);
      if (n > 0) {
        await db.exec("select public.registrar_auditoria('alteracao', 'empresas', $1, $2)", [
          id,
          ativo ? 'Empresa reativada.' : 'Empresa desativada.',
        ]);
      }
      return n;
    });
    if (afetadas === 0) return { ok: false, erro: 'Empresa não encontrada.' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao alterar a empresa.' };
  }

  revalidatePath('/admin/empresas');
  return { ok: true, dados: undefined };
}
