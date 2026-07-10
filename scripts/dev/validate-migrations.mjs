import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'C:/Users/gxfer/SMGO';
const SCRATCH = 'C:/Users/gxfer/AppData/Local/Temp/claude/c--Users-gxfer-SMGO/373f0e9d-295f-4e47-b97c-ed79430da50c/scratchpad';
const DATA_DIR = path.join(SCRATCH, 'pgdata');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55432,
  persistent: false,
});

function log(...a) { console.log(...a); }

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });

  log('>> initialising postgres...');
  await pg.initialise();
  log('>> starting...');
  await pg.start();
  log('>> createDatabase smgo');
  await pg.createDatabase('smgo');

  const client = pg.getPgClient('smgo');
  await client.connect();

  const version = (await client.query('select version()')).rows[0].version;
  log('>> ' + version.split(',')[0]);

  const run = async (label, sql) => {
    try {
      await client.query(sql);
      log(`   OK   ${label}`);
    } catch (e) {
      log(`   FAIL ${label}`);
      log(`        ${e.message}`);
      if (e.position) {
        const pos = parseInt(e.position, 10);
        const around = sql.slice(Math.max(0, pos - 200), pos + 200);
        log('        --- context ---');
        log(around.split('\n').map((l) => '        | ' + l).join('\n'));
      }
      if (e.hint)   log(`        hint: ${e.hint}`);
      if (e.detail) log(`        detail: ${e.detail}`);
      throw e;
    }
  };

  log('\n>> shim');
  await run('shim.sql', fs.readFileSync(path.join(ROOT, 'scripts/dev/supabase-shim.sql'), 'utf8'));

  log('\n>> migrations');
  const migDir = path.join(ROOT, 'supabase/migrations');
  const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    await run(f, fs.readFileSync(path.join(migDir, f), 'utf8'));
  }

  log('\n>> seed');
  await run('seed.sql', fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8'));

  await client.end();
  await pg.stop();
  log('\n>> ALL MIGRATIONS APPLIED');
}

main().catch(async (e) => {
  try { await pg.stop(); } catch {}
  console.error('\n>> ABORTED:', e.message);
  process.exit(1);
});
