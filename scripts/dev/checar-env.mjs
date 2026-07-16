/**
 * Confere o .env.local e testa a conexão real com o Postgres.
 *
 *   npm run env:check
 *
 * Nunca imprime o valor de um segredo.
 */
import fs from 'node:fs';
import pg from 'pg';

const vals = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split('\n')) {
  const t = l.trim();
  if (!t || t.startsWith('#') || !t.includes('=')) continue;
  const i = t.indexOf('=');
  vals[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
}

const DATABASE_URL = vals.DATABASE_URL ?? '';
const SESSION_SECRET = vals.SESSION_SECRET ?? '';
const UPLOADS_DIR = vals.UPLOADS_DIR ?? './uploads';
const SITE = vals.NEXT_PUBLIC_SITE_URL ?? '';

let falhas = 0;
const ok = (r, cond, extra = '') => {
  if (cond) console.log(`  OK    ${r}`);
  else {
    falhas++;
    console.log(`  FALHA ${r}${extra ? ' :: ' + extra : ''}`);
  }
};

console.log('\nVariáveis:');
ok('DATABASE_URL definida', DATABASE_URL.length > 0);
ok(
  'DATABASE_URL é postgres://',
  DATABASE_URL.startsWith('postgres://') || DATABASE_URL.startsWith('postgresql://'),
);
ok('DATABASE_URL sem placeholder', !/troque|senha-aqui|placeholder/i.test(DATABASE_URL));
ok('SESSION_SECRET com 32+ caracteres', SESSION_SECRET.length >= 32, `tem ${SESSION_SECRET.length}`);
ok('SESSION_SECRET sem placeholder', !/troque|placeholder/i.test(SESSION_SECRET));
ok('NEXT_PUBLIC_SITE_URL é URL http(s)', SITE === '' || /^https?:\/\//.test(SITE));

console.log('\nConexão:');
try {
  const client = new pg.Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 8000 });
  await client.connect();

  const um = await client.query('select 1 as um');
  ok('conecta e responde', um.rows[0]?.um === 1);

  const perfis = await client.query("select to_regclass('public.profiles') is not null as existe");
  ok(
    'schema aplicado (public.profiles existe)',
    perfis.rows[0]?.existe === true,
    'aplique o banco (docker compose up / bundle.sql)',
  );

  const papeis = await client.query(
    "select count(*)::int as n from pg_roles where rolname in ('anon','authenticated','service_role')",
  );
  ok('papéis anon/authenticated/service_role existem', papeis.rows[0]?.n === 3);

  const sessoes = await client.query("select to_regclass('auth.sessions') is not null as existe");
  ok('auth.sessions existe (migration de auth local)', sessoes.rows[0]?.existe === true);

  await client.end();
} catch (e) {
  ok('conexão com o Postgres', false, e.message);
}

console.log('\nUploads:');
try {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.accessSync(UPLOADS_DIR, fs.constants.W_OK);
  ok(`UPLOADS_DIR gravável (${UPLOADS_DIR})`, true);
} catch {
  ok(`UPLOADS_DIR gravável (${UPLOADS_DIR})`, false);
}

console.log(falhas === 0 ? '\nTudo certo.\n' : `\n${falhas} problema(s).\n`);
process.exit(falhas === 0 ? 0 : 1);
