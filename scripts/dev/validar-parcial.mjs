/**
 * Reproduz o erro 42P01 (`relation "public.projetos" does not exist`) e prova
 * que o bundle idempotente conserta um banco parcialmente aplicado.
 *
 *   1. aplica só as migrations 000000..000300 (sem criar `projetos`)
 *   2. roda 000500_submissions isolada        -> 42P01 em public.projetos
 *   3. roda bundle.sql inteiro                -> preenche o que falta
 *
 *   npm run db:parcial:test
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pgparcial');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55438,
  persistent: false,
});

const ler = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let passou = 0;
let falhou = 0;
const check = (r, ok, extra = '') => {
  if (ok) { passou++; console.log(`  PASS  ${r}`); }
  else { falhou++; console.log(`  FAIL  ${r}${extra ? ' :: ' + extra : ''}`); }
};

const contar = async (c, sql) => (await c.query(sql)).rows[0].n;

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });

  await pg.initialise();
  await pg.start();

  const admin = pg.getPgClient();
  await admin.connect();
  await admin.query(`create database smgo encoding 'UTF8' lc_collate 'C' lc_ctype 'C' template template0`);
  await admin.end();

  const c = pg.getPgClient('smgo');
  await c.connect();
  await c.query(ler('scripts/dev/supabase-shim.sql'));

  const DIR = 'supabase/migrations';
  const todas = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith('.sql')).sort();
  const ate300 = todas.filter((f) => f <= '20260101000300_dynamic_forms.sql');

  console.log('\n=== 1. banco parcial: só até a migration 000300 ===');
  for (const f of ate300) await c.query(ler(`${DIR}/${f}`));

  const temProjetos = await contar(c, `select count(*)::int n from pg_class c
     join pg_namespace s on s.oid=c.relnamespace
    where s.nspname='public' and c.relname='projetos'`);
  check('projetos NÃO existe (como esperado)', temProjetos === 0);
  console.log(`  ${ate300.length} migrations aplicadas de ${todas.length}`);

  console.log('\n=== 2. rodar 000500 fora de ordem reproduz o seu erro ===');
  try {
    await c.query(ler(`${DIR}/20260101000500_submissions.sql`));
    check('deve falhar', false, 'não lançou erro');
  } catch (e) {
    check(`falha com 42P01 (${e.code})`, e.code === '42P01', `code=${e.code}`);
    check('erro cita public.projetos', /projetos/.test(e.message), e.message);
    console.log(`  mensagem: ${e.message}`);
  }
  await c.query('rollback').catch(() => {});

  console.log('\n=== 3. bundle.sql conserta o banco parcial ===');
  try {
    await c.query(ler('supabase/bundle.sql'));
    check('bundle aplicou sobre banco parcial', true);
  } catch (e) {
    check('bundle aplicou sobre banco parcial', false, `${e.code}: ${e.message}`);
    await c.query('rollback').catch(() => {});
  }

  const tabelas = await contar(c, `select count(*)::int n from pg_class c
     join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r'`);
  check('24 tabelas', tabelas === 24, `n=${tabelas}`);

  const forms = await contar(c, `select count(*)::int n from public.form_versions
     where status='publicada' and schema_snapshot is not null`);
  check('3 formulários publicados', forms === 3, `n=${forms}`);

  const semRls = await contar(c, `select count(*)::int n from pg_class c
     join pg_namespace s on s.oid=c.relnamespace
    where s.nspname='public' and c.relkind='r' and not c.relrowsecurity`);
  check('nenhuma tabela sem RLS', semRls === 0);

  const secretarias = await contar(c, `select count(*)::int n from public.secretarias`);
  check('seed aplicado', secretarias === 10, `n=${secretarias}`);

  await c.end();
  await pg.stop();

  console.log(`\n  ${passou} passaram, ${falhou} falharam\n`);
  process.exit(falhou === 0 ? 0 : 1);
}

main().catch(async (e) => {
  try { await pg.stop(); } catch {}
  console.error('\nERRO FATAL:', e.message);
  process.exit(1);
});
