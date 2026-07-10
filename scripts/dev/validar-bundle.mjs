/**
 * Aplica supabase/bundle.sql como UMA ÚNICA execução num Postgres embarcado,
 * exatamente como o SQL Editor do Supabase faria, e confere o resultado.
 *
 *   npm run db:bundle:test
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pgbundle');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55436,
  persistent: false,
});

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase('smgo');

  const c = pg.getPgClient('smgo');
  await c.connect();

  // O shim reproduz o que o Supabase já tem pronto (auth, storage, roles).
  await c.query(fs.readFileSync(path.join(ROOT, 'scripts/dev/supabase-shim.sql'), 'utf8'));

  const bundle = fs.readFileSync(path.join(ROOT, 'supabase/bundle.sql'), 'utf8');

  console.log('>> aplicando bundle.sql em uma única execução…');
  await c.query(bundle);
  console.log('>> aplicado sem erro\n');

  const checagens = [
    ['tabelas', `select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r'`, 24],
    ['views', `select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='v'`, 11],
    ['tabelas sem RLS', `select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r' and not c.relrowsecurity`, 0],
    ['formulários publicados', `select count(*)::int n from public.form_versions where status='publicada' and schema_snapshot is not null`, 3],
    ['secretarias (seed)', `select count(*)::int n from public.secretarias`, 10],
    ['permissões (seed)', `select count(*)::int n from public.permissoes`, 24],
    ['bucket anexos', `select count(*)::int n from storage.buckets where id='anexos'`, 1],
  ];

  let falhas = 0;
  for (const [rotulo, sql, esperado] of checagens) {
    const n = (await c.query(sql)).rows[0].n;
    const ok = n === esperado;
    if (!ok) falhas++;
    console.log(`  ${ok ? 'OK  ' : 'FALHA'}  ${rotulo.padEnd(24)} ${n} (esperado ${esperado})`);
  }

  const policies = (await c.query(`select count(*)::int n from pg_policies where schemaname='public'`)).rows[0].n;
  console.log(`  OK    ${'policies de RLS'.padEnd(24)} ${policies}`);

  await c.end();
  await pg.stop();

  console.log(falhas === 0 ? '\n>> BUNDLE VÁLIDO\n' : `\n>> ${falhas} falha(s)\n`);
  process.exit(falhas === 0 ? 0 : 1);
}

main().catch(async (e) => {
  try { await pg.stop(); } catch {}
  console.error('\n>> ERRO:', e.message);
  if (e.position) {
    const bundle = fs.readFileSync(path.join(ROOT, 'supabase/bundle.sql'), 'utf8');
    const pos = Number(e.position);
    const antes = bundle.slice(0, pos);
    const linha = antes.split('\n').length;
    console.error(`>> linha ~${linha} de supabase/bundle.sql`);
    console.error(bundle.slice(Math.max(0, pos - 300), pos + 200));
  }
  process.exit(1);
});
