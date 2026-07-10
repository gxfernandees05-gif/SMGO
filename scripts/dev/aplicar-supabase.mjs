/**
 * Aplica migrations + seed num projeto Supabase REAL e verifica o resultado.
 *
 *   npm run db:deploy
 *
 * Lê SUPABASE_DB_URL de .env.local. Nada é impresso da senha.
 * Usa `supabase db push --db-url`, que fala direto com o Postgres remoto —
 * não exige `supabase login`, `supabase link` nem Docker.
 */
import { spawn } from 'node:child_process';
import { Client } from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function carregarEnvLocal() {
  const arquivo = path.join(ROOT, '.env.local');
  if (!fs.existsSync(arquivo)) return {};

  const env = {};
  for (const linha of fs.readFileSync(arquivo, 'utf8').split('\n')) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const i = limpa.indexOf('=');
    if (i < 0) continue;
    env[limpa.slice(0, i).trim()] = limpa.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

/** Esconde a senha ao ecoar a URL. */
function mascarar(url) {
  return url.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:********@');
}

function exec(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { shell: true, cwd: ROOT, stdio: 'inherit' });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} saiu com código ${code}`))));
  });
}

const env = { ...carregarEnvLocal(), ...process.env };
const DB_URL = env.SUPABASE_DB_URL;

if (!DB_URL) {
  console.error(`
ERRO: SUPABASE_DB_URL não encontrada.

Adicione ao arquivo .env.local:

  SUPABASE_DB_URL=postgresql://postgres.SEU_REF:SENHA@aws-0-REGIAO.pooler.supabase.com:5432/postgres

Onde encontrar: Supabase Dashboard → Project Settings → Database →
Connection string → URI (modo "Session", porta 5432).

Se a senha tiver caracteres especiais (@ : / ? # etc.), ela precisa estar
percent-encoded. Ex.: "p@ss" vira "p%40ss".
`);
  process.exit(1);
}

async function verificar() {
  const client = new Client({
    connectionString: DB_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  const consultas = [
    [
      'Tabelas em public',
      `select count(*)::int as n from pg_class c
        join pg_namespace ns on ns.oid = c.relnamespace
       where ns.nspname='public' and c.relkind='r'`,
      (n) => n >= 23,
      '>= 23',
    ],
    [
      'Views em public',
      `select count(*)::int as n from pg_class c
        join pg_namespace ns on ns.oid = c.relnamespace
       where ns.nspname='public' and c.relkind='v'`,
      (n) => n >= 11,
      '>= 11',
    ],
    [
      'Tabelas SEM RLS (deve ser 0)',
      `select count(*)::int as n from pg_class c
        join pg_namespace ns on ns.oid = c.relnamespace
       where ns.nspname='public' and c.relkind='r' and not c.relrowsecurity`,
      (n) => n === 0,
      '0',
    ],
    [
      'Policies de RLS',
      `select count(*)::int as n from pg_policies where schemaname='public'`,
      (n) => n >= 30,
      '>= 30',
    ],
    [
      'Formulários publicados',
      `select count(*)::int as n from public.forms f
        join public.form_versions v on v.form_id=f.id
       where v.status='publicada' and v.schema_snapshot is not null`,
      (n) => n === 3,
      '3',
    ],
    [
      'Campos dos formulários',
      `select count(*)::int as n from public.form_fields`,
      (n) => n >= 60,
      '>= 60',
    ],
    [
      'Secretarias (seed)',
      `select count(*)::int as n from public.secretarias`,
      (n) => n >= 10,
      '>= 10',
    ],
    [
      'Permissões (seed)',
      `select count(*)::int as n from public.permissoes`,
      (n) => n >= 24,
      '>= 24',
    ],
    [
      'Bucket de anexos',
      `select count(*)::int as n from storage.buckets where id='anexos'`,
      (n) => n === 1,
      '1',
    ],
  ];

  let falhas = 0;
  console.log('\n── Verificação no banco remoto ──\n');

  for (const [rotulo, sql, ok, esperado] of consultas) {
    try {
      const n = (await client.query(sql)).rows[0].n;
      const passou = ok(n);
      if (!passou) falhas++;
      console.log(`  ${passou ? 'OK  ' : 'FALHA'}  ${rotulo.padEnd(32)} ${n}  (esperado ${esperado})`);
    } catch (e) {
      falhas++;
      console.log(`  FALHA  ${rotulo.padEnd(32)} ${e.message}`);
    }
  }

  const forms = await client.query(
    `select f.slug, v.versao,
            (select count(*) from public.form_sections s where s.form_version_id=v.id) as secoes
       from public.forms f
       join public.form_versions v on v.form_id=f.id and v.status='publicada'
      order by f.ordem`,
  );

  console.log('\n  Formulários publicados:');
  for (const r of forms.rows) {
    console.log(`    · ${r.slug} (v${r.versao}, ${r.secoes} seções)`);
  }

  await client.end();
  return falhas;
}

async function main() {
  console.log(`>> Alvo: ${mascarar(DB_URL)}\n`);

  console.log('>> Aplicando migrations e seed…\n');
  await exec('npx', [
    '--yes',
    'supabase@latest',
    'db',
    'push',
    '--db-url',
    `"${DB_URL}"`,
    '--include-all',
    '--include-seed',
    '--yes',
  ]);

  const falhas = await verificar();

  if (falhas > 0) {
    console.log(`\n>> ${falhas} verificação(ões) falharam.\n`);
    process.exit(1);
  }

  console.log('\n>> Banco aplicado e verificado com sucesso.\n');
}

main().catch((e) => {
  console.error(`\n>> ERRO: ${e.message}\n`);
  process.exit(1);
});
