import 'server-only';

import { headers } from 'next/headers';
import { Pool, types, type PoolClient, type QueryResultRow } from 'pg';
import { envServidor } from '@/lib/env';

// O PostgREST devolvia números como number e datas como string ISO — e todo o
// código foi escrito sobre esses shapes. Reproduzimos:
types.setTypeParser(types.builtins.INT8, (v) => Number(v));
types.setTypeParser(types.builtins.NUMERIC, (v) => Number(v));
// timestamptz/timestamp/date chegam como string, no formato do Postgres; o
// `formatadores.ts` e o date-fns já lidam com isso.
types.setTypeParser(types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());
types.setTypeParser(types.builtins.TIMESTAMP, (v) => v);
types.setTypeParser(types.builtins.DATE, (v) => v);

/**
 * Camada de acesso ao Postgres.
 *
 * O RLS continua sendo a camada de segurança real, como era no Supabase:
 * cada operação roda numa transação que assume o papel adequado via
 * `SET LOCAL ROLE` e injeta a identidade do usuário no GUC
 * `request.jwt.claim.sub` — exatamente o que `auth.uid()` lê no banco.
 *
 * - `comUsuario(userId, fn)`  → papel `authenticated`, RLS aplicado
 * - `comAnon(fn)`             → papel `anon` (só funções SECURITY DEFINER)
 * - `comServico(fn)`          → papel `service_role`, IGNORA RLS
 *
 * `comServico` substitui o antigo client admin: use apenas depois de já ter
 * verificado que o chamador pode fazer a operação.
 */

declare global {
  // Reaproveita o pool entre reloads do dev server (HMR cria módulos novos).
  var __smgoPool: Pool | undefined;
}

function pool(): Pool {
  if (!globalThis.__smgoPool) {
    const { DATABASE_URL } = envServidor();
    globalThis.__smgoPool = new Pool({
      connectionString: DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      // Falha rápido: melhor um erro claro do que uma requisição pendurada.
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalThis.__smgoPool;
}

export type Linha = QueryResultRow;

/** Executor ligado à transação corrente. */
export type Db = {
  /** Todas as linhas. */
  todas<T extends Linha = Linha>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Primeira linha ou null. */
  uma<T extends Linha = Linha>(sql: string, params?: unknown[]): Promise<T | null>;
  /** Executa e devolve o número de linhas afetadas. */
  exec(sql: string, params?: unknown[]): Promise<number>;
  /** Valor escalar da primeira coluna da primeira linha. */
  valor<T>(sql: string, params?: unknown[]): Promise<T | null>;
};

function executor(client: PoolClient): Db {
  return {
    async todas<T extends Linha>(sql: string, params?: unknown[]) {
      const r = await client.query<T>(sql, params as never[]);
      return r.rows;
    },
    async uma<T extends Linha>(sql: string, params?: unknown[]) {
      const r = await client.query<T>(sql, params as never[]);
      return (r.rows[0] ?? null) as T | null;
    },
    async exec(sql: string, params?: unknown[]) {
      const r = await client.query(sql, params as never[]);
      return r.rowCount ?? 0;
    },
    async valor<T>(sql: string, params?: unknown[]) {
      const r = await client.query(sql, params as never[]);
      if (r.rows.length === 0) return null;
      const primeira = r.rows[0] as Record<string, unknown>;
      const chave = r.fields[0]?.name;
      return (chave ? primeira[chave] : Object.values(primeira)[0]) as T | null;
    },
  };
}

type Papel = 'anon' | 'authenticated' | 'service_role';

/**
 * Headers da requisição corrente, no formato que request_ip() e
 * request_user_agent() leem do GUC `request.headers` (antes era o PostgREST
 * quem o injetava). Fora de uma requisição (build, script), devolve null e a
 * auditoria grava IP/user-agent nulos — como qualquer chamada administrativa.
 */
async function cabecalhosRequisicao(): Promise<string | null> {
  try {
    const h = await headers();
    return JSON.stringify({
      'x-forwarded-for': h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? '',
      'x-real-ip': h.get('x-real-ip') ?? '',
      'user-agent': h.get('user-agent') ?? '',
    });
  } catch {
    return null;
  }
}

async function comPapel<T>(
  papel: Papel,
  userId: string | null,
  fn: (db: Db) => Promise<T>,
): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query('begin');
    // SET ROLE não aceita parâmetro; `papel` vem de um tipo fechado, nunca de
    // entrada externa.
    await client.query(`set local role ${papel}`);
    // auth.role() lê este GUC; auth.uid() lê o `sub`. `true` = escopo local
    // à transação: nada vaza para a próxima requisição que pegar a conexão.
    await client.query("select set_config('request.jwt.claim.role', $1, true)", [papel]);
    if (userId) {
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    }
    const cabecalhos = await cabecalhosRequisicao();
    if (cabecalhos) {
      // request_ip()/request_user_agent() (auditoria e histórico) leem daqui.
      await client.query("select set_config('request.headers', $1, true)", [cabecalhos]);
    }
    const resultado = await fn(executor(client));
    await client.query('commit');
    return resultado;
  } catch (erro) {
    await client.query('rollback').catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

/** Executa `fn` como o usuário autenticado `userId`. RLS aplicado. */
export function comUsuario<T>(userId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return comPapel('authenticated', userId, fn);
}

/** Executa `fn` como anônimo (fluxo de link público). */
export function comAnon<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return comPapel('anon', null, fn);
}

/**
 * Executa `fn` como `service_role` — IGNORA RLS.
 * Use apenas em código que já verificou a permissão do chamador.
 */
export function comServico<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return comPapel('service_role', null, fn);
}
