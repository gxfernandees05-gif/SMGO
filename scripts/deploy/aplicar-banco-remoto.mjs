/**
 * Aplica o schema no Supabase REMOTO por conexão direta e verifica o resultado.
 *
 *   npm run db:push
 *
 * Lê SUPABASE_DB_URL de .env.local (a connection string do Postgres). Roda o
 * bundle idempotente inteiro — seguro de reaplicar: usa `if not exists`,
 * `create or replace`, `drop ... if exists` e `on conflict do nothing`, então
 * não duplica nem apaga DADOS; apenas reconcilia o schema com o código.
 *
 * É o equivalente, para o banco, do que `vercel --prod` faz para o site.
 */
import { Client } from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function env() {
  const out = {};
  for (const l of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split('\n')) {
    const t = l.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

function mascarar(url) {
  return url.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:********@');
}

const DB_URL = env().SUPABASE_DB_URL;
if (!DB_URL) {
  console.error(`
ERRO: SUPABASE_DB_URL não encontrada no .env.local.

Onde pegar: Supabase Dashboard → Project Settings → Database →
"Connection string" → aba "URI" (modo Session, porta 5432).

Adicione ao .env.local:
  SUPABASE_DB_URL=postgresql://postgres.SEU_REF:SENHA@aws-0-REGIAO.pooler.supabase.com:5432/postgres

Se a senha tiver @ : / # etc., precisa estar percent-encoded (p@ss -> p%40ss).
`);
  process.exit(1);
}

async function main() {
  console.log(`>> Alvo: ${mascarar(DB_URL)}\n`);

  const bundle = fs.readFileSync(path.join(ROOT, 'supabase/bundle.sql'), 'utf8');

  const client = new Client({ connectionString: DB_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();

  console.log('>> Aplicando supabase/bundle.sql (idempotente)…');
  try {
    await client.query(bundle);
    console.log('>> Aplicado sem erro.\n');
  } catch (e) {
    console.error('\n>> ERRO ao aplicar:', e.message);
    if (e.position) {
      const linha = bundle.slice(0, Number(e.position)).split('\n').length;
      console.error(`>> perto da linha ${linha} de supabase/bundle.sql`);
    }
    await client.end();
    process.exit(1);
  }

  // Verificação
  const q = async (sql) => (await client.query(sql)).rows[0].n;
  const checagens = [
    ['tabelas (>= 24)', `select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r'`, (n) => n >= 24],
    ['tabelas SEM RLS (= 0)', `select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r' and not c.relrowsecurity`, (n) => n === 0],
    ['formulários publicados (= 3)', `select count(*)::int n from public.form_versions where status='publicada' and schema_snapshot is not null`, (n) => n === 3],
    ['coluna links_publicos.projeto_id', `select count(*)::int n from information_schema.columns where table_schema='public' and table_name='links_publicos' and column_name='projeto_id'`, (n) => n === 1],
    ['função prefill_informacoes_gerais', `select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='prefill_informacoes_gerais'`, (n) => n === 1],
    ['secretarias (seed)', `select count(*)::int n from public.secretarias`, (n) => n >= 10],
    ['bucket anexos', `select count(*)::int n from storage.buckets where id='anexos'`, (n) => n === 1],
  ];

  let falhas = 0;
  console.log('── Verificação no banco remoto ──\n');
  for (const [rotulo, sql, ok] of checagens) {
    try {
      const n = await q(sql);
      const passou = ok(n);
      if (!passou) falhas++;
      console.log(`  ${passou ? 'OK  ' : 'FALHA'}  ${rotulo.padEnd(34)} ${n}`);
    } catch (e) {
      falhas++;
      console.log(`  FALHA  ${rotulo.padEnd(34)} ${e.message}`);
    }
  }

  await client.end();
  console.log(falhas === 0 ? '\n>> Banco atualizado e verificado.\n' : `\n>> ${falhas} verificação(ões) falharam.\n`);
  process.exit(falhas === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('\n>> ERRO:', e.message);
  process.exit(1);
});
