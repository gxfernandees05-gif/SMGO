'use server';

/**
 * Consultas chamadas pelo CLIENTE (via TanStack Query) que antes iam direto ao
 * PostgREST com a anon key. Agora passam por aqui: mesma autorização (RLS via
 * comUsuario), sem expor o banco ao navegador.
 */

import { z } from 'zod';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { formatarCnpj } from '@/lib/validadores';
import type { FonteOpcoes } from '@/lib/formularios/tipos';

// ---- Notificações -----------------------------------------------------------

export type NotificacaoResumo = {
  id: string;
  tipo: string;
  titulo: string;
  mensagem: string | null;
  link: string | null;
  lida: boolean;
  created_at: string;
};

export async function listarNotificacoes(): Promise<NotificacaoResumo[]> {
  const perfil = await exigirUsuario();
  return comUsuario(perfil.id, (db) =>
    db.todas<NotificacaoResumo>(
      `select id, tipo, titulo, mensagem, link, lida, created_at
         from public.notificacoes
        order by created_at desc
        limit 20`,
    ),
  );
}

export async function marcarNotificacaoLida(id: string): Promise<void> {
  const perfil = await exigirUsuario();
  const uuid = z.string().uuid().parse(id);
  await comUsuario(perfil.id, (db) =>
    db.exec('update public.notificacoes set lida = true, lida_em = now() where id = $1', [uuid]),
  );
}

export async function marcarTodasNotificacoesLidas(): Promise<void> {
  const perfil = await exigirUsuario();
  await comUsuario(perfil.id, (db) =>
    db.exec('update public.notificacoes set lida = true, lida_em = now() where not lida'),
  );
}

// ---- Comentários de projeto ---------------------------------------------------

export type ComentarioProjeto = {
  id: string;
  texto: string;
  created_at: string;
  usuario_id: string;
  profiles: { nome_completo: string | null; email: string | null } | null;
};

export async function listarComentarios(projetoId: string): Promise<ComentarioProjeto[]> {
  const perfil = await exigirUsuario();
  const uuid = z.string().uuid().parse(projetoId);
  return comUsuario(perfil.id, (db) =>
    db.todas<ComentarioProjeto>(
      `select c.id, c.texto, c.created_at, c.usuario_id,
              json_build_object('nome_completo', p.nome_completo, 'email', p.email) as profiles
         from public.comentarios c
         left join public.profiles p on p.id = c.usuario_id
        where c.projeto_id = $1 and c.deleted_at is null
        order by c.created_at desc`,
      [uuid],
    ),
  );
}

export async function publicarComentario(projetoId: string, texto: string): Promise<{ ok: boolean; erro?: string }> {
  const perfil = await exigirUsuario();
  const uuid = z.string().uuid().parse(projetoId);
  const conteudo = texto.trim();
  if (!conteudo || conteudo.length > 2000) {
    return { ok: false, erro: 'Comentário vazio ou longo demais.' };
  }

  // RLS exige usuario_id = auth.uid(); o insert devolve 0 linhas se barrado.
  const inseridas = await comUsuario(perfil.id, (db) =>
    db.exec('insert into public.comentarios (projeto_id, usuario_id, texto) values ($1, $2, $3)', [
      uuid,
      perfil.id,
      conteudo,
    ]),
  );

  return inseridas > 0 ? { ok: true } : { ok: false, erro: 'Não foi possível comentar.' };
}

// ---- Empresas por CNPJ ---------------------------------------------------------

export type EmpresaResumo = { id: string; razao_social: string; nome_fantasia: string | null };

export async function buscarEmpresaPorCnpj(cnpjDigitos: string): Promise<EmpresaResumo | null> {
  const perfil = await exigirUsuario();
  const cnpj = z.string().regex(/^\d{14}$/).parse(cnpjDigitos);
  return comUsuario(perfil.id, (db) =>
    db.uma<EmpresaResumo>(
      'select id, razao_social, nome_fantasia from public.empresas where cnpj = $1',
      [cnpj],
    ),
  );
}

// ---- Opções dinâmicas de formulário --------------------------------------------

export type OpcaoDinamica = { valor: string; rotulo: string };

const CONSULTAS_OPCOES: Record<FonteOpcoes, string> = {
  secretarias: `select id as valor, sigla || ' — ' || nome as rotulo
                  from public.secretarias where ativo order by nome`,
  empresas: `select id as valor, razao_social as rotulo_base, cnpj
               from public.empresas where ativo order by razao_social`,
  bairros: `select id as valor, nome as rotulo from public.bairros where ativo order by nome`,
  projetos: `select id as valor, codigo || ' — ' || nome as rotulo
               from public.projetos where ativo order by created_at desc`,
};

export async function listarOpcoesDinamicas(fonte: FonteOpcoes): Promise<OpcaoDinamica[]> {
  const perfil = await exigirUsuario();
  const sql = CONSULTAS_OPCOES[fonte];
  if (!sql) return [];

  return comUsuario(perfil.id, async (db) => {
    if (fonte === 'empresas') {
      const linhas = await db.todas<{ valor: string; rotulo_base: string; cnpj: string }>(sql);
      return linhas.map((l) => ({ valor: l.valor, rotulo: `${l.rotulo_base} (${formatarCnpj(l.cnpj)})` }));
    }
    return db.todas<OpcaoDinamica>(sql);
  });
}
