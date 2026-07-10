/**
 * Concatena as 15 migrations + o seed num único arquivo, na ordem correta,
 * para colar no SQL Editor do Supabase.
 *
 *   npm run db:bundle
 *
 * Existe porque o SQL Editor não conhece a ordem das migrations: rodar o seed
 * antes delas falha com `relation "public.permissoes" does not exist`.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIR = path.join(ROOT, 'supabase/migrations');
const SAIDA = path.join(ROOT, 'supabase/bundle.sql');

// A ordenação lexicográfica dos nomes coincide com a ordem cronológica.
const migrations = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();

const partes = [
  `-- =============================================================================
-- SMGO :: BUNDLE COMPLETO
--
-- GERADO AUTOMATICAMENTE por scripts/dev/gerar-bundle.mjs — não edite.
--
-- Contém, NESTA ORDEM: as ${migrations.length} migrations e depois o seed.
-- A ordem importa: o seed insere em tabelas que as migrations criam.
--
-- Como usar: Supabase Dashboard -> SQL Editor -> New query -> colar tudo -> Run.
--
-- IDEMPOTENTE: reaplicar este arquivo é seguro e não duplica nada. Todo DDL usa
-- "if not exists", "create or replace", ou é precedido do "drop ... if exists"
-- correspondente; os enums estão em blocos DO que ignoram duplicate_object.
--
-- Ressalva: "create table if not exists" PULA uma tabela que já exista, mesmo
-- que ela esteja incompleta. Se uma execução anterior falhou no meio de um
-- CREATE TABLE, rode supabase/reset.sql antes.
-- =============================================================================

`,
];

for (const arquivo of migrations) {
  partes.push(`
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: ${arquivo}
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

${fs.readFileSync(path.join(DIR, arquivo), 'utf8').trim()}
`);
}

partes.push(`
-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SEED (por último: depende das tabelas acima)
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

${fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8').trim()}
`);

const conteudo = partes.join('\n');
fs.writeFileSync(SAIDA, conteudo);

const linhas = conteudo.split('\n').length;
const kb = (Buffer.byteLength(conteudo, 'utf8') / 1024).toFixed(1);
console.log(`>> supabase/bundle.sql — ${migrations.length} migrations + seed`);
console.log(`>> ${linhas} linhas, ${kb} KB`);
