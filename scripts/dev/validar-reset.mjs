/**
 * Prova, num Postgres embarcado, que as migrations são reaplicáveis:
 *
 *   1. bundle.sql numa base limpa                  -> funciona
 *   2. bundle.sql de novo, SEM reset               -> funciona (idempotente)
 *   3. uma migration isolada, reaplicada           -> funciona
 *   4. DELETE direto no Storage                    -> bloqueado (42501)
 *   5. reset.sql                                   -> limpa o schema public
 *   6. bundle.sql outra vez                        -> funciona
 *
 *   npm run db:reset:test
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pgreset');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55437,
  persistent: false,
});

const ler = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let passou = 0;
let falhou = 0;

function check(rotulo, ok, extra = '') {
  if (ok) {
    passou++;
    console.log(`  PASS  ${rotulo}`);
  } else {
    falhou++;
    console.log(`  FAIL  ${rotulo}${extra ? ' :: ' + extra : ''}`);
  }
}

async function contarTabelas(c) {
  const r = await c.query(
    `select count(*)::int n from pg_class c
       join pg_namespace s on s.oid = c.relnamespace
      where s.nspname='public' and c.relkind='r'`,
  );
  return r.rows[0].n;
}

async function estado(c) {
  const q = async (sql) => (await c.query(sql)).rows[0].n;
  return {
    tabelas: await contarTabelas(c),
    views: await q(`select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace
                     where s.nspname='public' and c.relkind='v'`),
    enums: await q(`select count(*)::int n from pg_type t join pg_namespace s on s.oid=t.typnamespace
                     where s.nspname='public' and t.typtype='e'`),
    policies: await q(`select count(*)::int n from pg_policies where schemaname='public'`),
    formularios: await q(`select count(*)::int n from public.form_versions
                           where status='publicada' and schema_snapshot is not null`),
    secretarias: await q(`select count(*)::int n from public.secretarias`),
    permissoes: await q(`select count(*)::int n from public.permissoes`),
    semRls: await q(`select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace
                      where s.nspname='public' and c.relkind='r' and not c.relrowsecurity`),
    triggers: await q(`select count(*)::int n from pg_trigger where not tgisinternal`),
  };
}

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });

  await pg.initialise();
  await pg.start();

  // O Supabase roda em UTF-8. O initdb no Windows herda WIN1252 do locale, e
  // aí qualquer caractere fora do Latin-1 falha na ingestão — um problema do
  // harness, não do SQL. Criamos o banco explicitamente em UTF-8.
  const admin = pg.getPgClient();
  await admin.connect();
  await admin.query(`create database smgo encoding 'UTF8' lc_collate 'C' lc_ctype 'C' template template0`);
  await admin.end();

  const c = pg.getPgClient('smgo');
  await c.connect();
  console.log(`>> server_encoding = ${(await c.query('show server_encoding')).rows[0].server_encoding}`);

  await c.query(ler('scripts/dev/supabase-shim.sql'));

  const bundle = ler('supabase/bundle.sql');
  const reset = ler('supabase/reset.sql');

  console.log('\n=== 1. bundle numa base limpa ===');
  await c.query(bundle);
  const primeiro = await estado(c);
  check('aplicou sem erro', true);
  check('24 tabelas', primeiro.tabelas === 24, `n=${primeiro.tabelas}`);
  check('12 enums', primeiro.enums === 12, `n=${primeiro.enums}`);
  check('3 formulários publicados', primeiro.formularios === 3);

  console.log('\n=== 2. bundle DE NOVO, sem reset (deve ser idempotente) ===');
  try {
    await c.query(bundle);
    check('reaplicou sem erro', true);
  } catch (e) {
    check('reaplicou sem erro', false, `${e.code}: ${e.message}`);
    await c.query('rollback').catch(() => {});
  }

  const segundo = await estado(c);
  check('nada duplicou (tabelas)', segundo.tabelas === primeiro.tabelas, `${primeiro.tabelas} -> ${segundo.tabelas}`);
  check('nada duplicou (views)', segundo.views === primeiro.views);
  check('nada duplicou (enums)', segundo.enums === primeiro.enums);
  check('nada duplicou (policies)', segundo.policies === primeiro.policies, `${primeiro.policies} -> ${segundo.policies}`);
  check('nada duplicou (triggers)', segundo.triggers === primeiro.triggers, `${primeiro.triggers} -> ${segundo.triggers}`);
  check('formulários não duplicaram', segundo.formularios === 3, `n=${segundo.formularios}`);
  check('seed não duplicou (secretarias)', segundo.secretarias === primeiro.secretarias);
  check('seed não duplicou (permissões)', segundo.permissoes === primeiro.permissoes);

  console.log('\n=== 3. uma migration isolada, reaplicada ===');
  try {
    await c.query(ler('supabase/migrations/20260101000100_core_orgs.sql'));
    check('core_orgs reaplicada sem erro', true);
  } catch (e) {
    check('core_orgs reaplicada sem erro', false, `${e.code}: ${e.message}`);
    await c.query('rollback').catch(() => {});
  }

  console.log('\n=== 4. DELETE direto no Storage é bloqueado ===');
  try {
    await c.query(`delete from storage.buckets where id = 'anexos'`);
    check('storage.protect_delete impede DELETE', false, 'não lançou erro');
  } catch (e) {
    check(`storage.protect_delete impede DELETE (${e.code})`, e.code === '42501');
  }
  await c.query('rollback').catch(() => {});

  console.log('\n=== 5. reset.sql ===');
  await c.query(reset);
  check('schema public zerado', (await contarTabelas(c)) === 0);

  const trigger = await c.query(
    `select count(*)::int n from pg_trigger where tgname = 'on_auth_user_created' and not tgisinternal`,
  );
  check('trigger em auth.users removido', trigger.rows[0].n === 0);

  const policiesStorage = await c.query(
    `select count(*)::int n from pg_policies where schemaname='storage' and policyname like 'anexos_%'`,
  );
  check('policies do Storage removidas', policiesStorage.rows[0].n === 0);

  // O bucket sobrevive de propósito: apagá-lo por SQL é proibido, e a migration
  // o reinsere com `on conflict do nothing`.
  const bucket = await c.query(`select count(*)::int n from storage.buckets where id='anexos'`);
  check('bucket anexos preservado (não se apaga por SQL)', bucket.rows[0].n === 1);

  console.log('\n=== 6. bundle outra vez, após o reset ===');
  await c.query(bundle);
  const final = await estado(c);
  check('aplicou sem erro, mesmo com o bucket preexistente', true);
  check('24 tabelas', final.tabelas === 24);
  check('3 formulários publicados', final.formularios === 3);
  check('nenhuma tabela sem RLS', final.semRls === 0);

  const policies2 = await c.query(
    `select count(*)::int n from pg_policies where schemaname='storage' and policyname like 'anexos_%'`,
  );
  // 5 = select/insert/delete/update (autenticado) + insert_publico (anon).
  check('5 policies do Storage recriadas', policies2.rows[0].n === 5, `n=${policies2.rows[0].n}`);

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
