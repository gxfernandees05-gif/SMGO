/**
 * Testa links amarrados a projeto: progressão de fase + prefill + histórico.
 *
 *   npm run db:test:projeto
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pgprojeto');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55442,
  persistent: false,
});

let passou = 0;
let falhou = 0;
const check = (r, ok, extra = '') => {
  if (ok) { passou++; console.log(`  PASS  ${r}`); }
  else { falhou++; console.log(`  FAIL  ${r}${extra ? ' :: ' + extra : ''}`); }
};

async function comoAnon(c, fn) {
  await c.query('set role anon');
  try { return await fn(); } finally { await c.query('reset role').catch(() => {}); }
}
async function comoAdmin(c, id, fn) {
  await c.query('set role authenticated');
  await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
  try { return await fn(); } finally {
    await c.query('reset role').catch(() => {});
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`).catch(() => {});
  }
}
const rpc = (c, nome, args) =>
  c.query(`select ${nome}(${Object.keys(args).map((_, i) => `$${i + 1}`).join(',')}) as r`, Object.values(args))
    .then((r) => r.rows[0].r);

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  await pg.initialise();
  await pg.start();
  const a = pg.getPgClient();
  await a.connect();
  await a.query(`create database smgo encoding 'UTF8' lc_collate 'C' lc_ctype 'C' template template0`);
  await a.end();

  const c = pg.getPgClient('smgo');
  await c.connect();
  await c.query(fs.readFileSync(path.join(ROOT, 'scripts/dev/supabase-shim.sql'), 'utf8'));
  const dir = path.join(ROOT, 'supabase/migrations');
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  await c.query(fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8'));
  await c.query('grant usage on schema public to anon');

  const uAdmin = '11111111-1111-1111-1111-111111111111';
  await c.query(`insert into auth.users (id, email) values ($1, 'admin@smgo.gov.br')`, [uAdmin]);
  await c.query(`update public.profiles set role='admin' where id=$1`, [uAdmin]);

  const secretaria = (await c.query(`select id from public.secretarias where sigla='SMGO'`)).rows[0].id;
  const bairro = (await c.query(`select id from public.bairros where nome='Centro'`)).rows[0].id;
  const formPlan = (await c.query(`select id from public.forms where slug='projetos-em-planejamento'`)).rows[0].id;
  const formLicit = (await c.query(`select id from public.forms where slug='projetos-em-licitacao'`)).rows[0].id;

  // ---------------------------------------------------------------------------
  console.log('\n=== 1. Cria projeto via Form 01 (planejamento) + aprova ===');
  const link1 = (await comoAdmin(c, uAdmin, () =>
    c.query(`insert into public.links_publicos (form_id, secretaria_id, created_by) values ($1,$2,$3) returning token`,
      [formPlan, secretaria, uAdmin]))).rows[0].token;

  const dadosPlan = {
    secretaria_responsavel: secretaria, responsavel_preenchimento: 'Ana', data_preenchimento: '2026-07-11',
    nome_projeto: 'Reforma da Praça Central', objetivo_projeto: 'Revitalização completa',
    endereco_referencia: 'Rua das Flores, 100', bairro, coordenadas: { lat: -22.91, lng: -42.81 },
    area_tematica: 'infraestrutura', projeto_estruturante: 'sim', prioridade: 'alta',
    etapa_atual: 'projeto_basico', existe_entrave: 'nao', valor_estimado: 250000,
  };
  const env1 = await comoAnon(c, () => rpc(c, 'public.enviar_submissao_publica',
    { p_token: link1, p_dados: JSON.stringify(dadosPlan), p_nome: 'Ana', p_email: 'ana@marica.rj.gov.br', p_bairro: bairro, p_empresa: null }));
  const sub1 = env1.submission_id;
  await comoAdmin(c, uAdmin, () => rpc(c, 'public.aprovar_submissao', { p_id: sub1 }));

  const proj = (await c.query(`select id, codigo, nome, fase from public.projetos`)).rows[0];
  check('1 projeto criado', (await c.query(`select count(*)::int n from public.projetos`)).rows[0].n === 1);
  check("fase = 'planejamento'", proj.fase === 'planejamento', proj.fase);
  check('nome promovido', proj.nome === 'Reforma da Praça Central');

  // ---------------------------------------------------------------------------
  console.log('\n=== 2. Link da PRÓXIMA fase (Licitação) amarrado ao projeto ===');
  const link2 = (await comoAdmin(c, uAdmin, () =>
    c.query(`insert into public.links_publicos (form_id, secretaria_id, projeto_id, created_by) values ($1,$2,$3,$4) returning token`,
      [formLicit, secretaria, proj.id, uAdmin]))).rows[0].token;

  const info = await comoAnon(c, () => rpc(c, 'public.obter_formulario_publico', { p_token: link2 }));
  check('retorna o projeto vinculado', info.projeto?.codigo === proj.codigo, JSON.stringify(info.projeto));
  check('prefill traz nome_projeto', info.prefill?.nome_projeto === 'Reforma da Praça Central', JSON.stringify(info.prefill));
  check('prefill traz endereço', info.prefill?.endereco_referencia === 'Rua das Flores, 100');
  check('prefill traz bairro', info.prefill?.bairro === bairro);
  check('prefill traz coordenadas', info.prefill?.coordenadas?.lat === -22.91);
  check('prefill NÃO traz identificação', info.prefill?.secretaria_responsavel === undefined,
    JSON.stringify(info.prefill?.secretaria_responsavel));
  check('prefill NÃO traz campo de fase (etapa_atual)', info.prefill?.etapa_atual === undefined);

  // ---------------------------------------------------------------------------
  console.log('\n=== 3. Envia Licitação + aprova -> ATUALIZA o mesmo projeto ===');
  const dadosLicit = {
    ...Object.fromEntries(Object.entries(info.prefill)), // simula o prefill mantido pela UI
    secretaria_responsavel: secretaria, responsavel_preenchimento: 'Bruno', data_preenchimento: '2026-08-01',
    status_licitacao: 'edital_publicado', modalidade: 'pregao', valor_orcado: 240000,
  };
  const env2 = await comoAnon(c, () => rpc(c, 'public.enviar_submissao_publica',
    { p_token: link2, p_dados: JSON.stringify(dadosLicit), p_nome: 'Bruno', p_email: 'bruno@marica.rj.gov.br', p_bairro: bairro, p_empresa: null }));
  const sub2 = env2.submission_id;

  const subAntes = (await c.query(`select projeto_id, status from public.submissions where id=$1`, [sub2])).rows[0];
  check('submissão já nasce ligada ao projeto', subAntes.projeto_id === proj.id);
  check("ainda em análise (não mexeu no projeto)", subAntes.status === 'em_analise');

  const faseAntes = (await c.query(`select fase from public.projetos where id=$1`, [proj.id])).rows[0].fase;
  check('fase NÃO mudou antes de aprovar', faseAntes === 'planejamento');

  await comoAdmin(c, uAdmin, () => rpc(c, 'public.aprovar_submissao', { p_id: sub2 }));

  const nProjetos = (await c.query(`select count(*)::int n from public.projetos`)).rows[0].n;
  check('CONTINUA 1 projeto (não criou outro)', nProjetos === 1, `n=${nProjetos}`);

  const depois = (await c.query(`select fase, valor_orcado, nome from public.projetos where id=$1`, [proj.id])).rows[0];
  check("fase avançou para 'licitacao'", depois.fase === 'licitacao', depois.fase);
  check('valor_orcado promovido da licitação', Number(depois.valor_orcado) === 240000);
  check('nome preservado', depois.nome === 'Reforma da Praça Central');

  // ---------------------------------------------------------------------------
  console.log('\n=== 4. Histórico: as duas submissões preservadas ===');
  const subs = (await c.query(
    `select s.protocolo, f.slug, s.status from public.submissions s
       join public.forms f on f.id=s.form_id where s.projeto_id=$1 order by s.created_at`, [proj.id])).rows;
  check('2 submissões no projeto', subs.length === 2, `n=${subs.length}`);
  check('1ª é planejamento', subs[0].slug === 'projetos-em-planejamento');
  check('2ª é licitação', subs[1].slug === 'projetos-em-licitacao');
  check('ambas aprovadas', subs.every((s) => s.status === 'aprovado'));

  const eventos = (await c.query(`select count(*)::int n from public.projeto_eventos where projeto_id=$1`, [proj.id])).rows[0].n;
  check('timeline registrou os 2 envios', eventos >= 2, `n=${eventos}`);

  // ---------------------------------------------------------------------------
  console.log('\n=== 5. Link SEM projeto continua criando projeto novo ===');
  const link3 = (await comoAdmin(c, uAdmin, () =>
    c.query(`insert into public.links_publicos (form_id, secretaria_id, created_by) values ($1,$2,$3) returning token`,
      [formPlan, secretaria, uAdmin]))).rows[0].token;
  const info3 = await comoAnon(c, () => rpc(c, 'public.obter_formulario_publico', { p_token: link3 }));
  check('link sem projeto: projeto = null', info3.projeto === null);
  check('link sem projeto: prefill vazio', JSON.stringify(info3.prefill) === '{}');

  await c.end();
  await pg.stop();
  console.log(`\n  ${passou} passaram, ${falhou} falharam\n`);
  process.exit(falhou === 0 ? 0 : 1);
}

main().catch(async (e) => {
  try { await pg.stop(); } catch {}
  console.error('\nERRO FATAL:', e.message, '\n', e.stack);
  process.exit(1);
});
