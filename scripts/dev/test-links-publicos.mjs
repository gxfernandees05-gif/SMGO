/**
 * Testa o fluxo de link público num Postgres embarcado.
 *
 *   npm run db:test:publico
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pgpublico');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55441,
  persistent: false,
});

let passou = 0;
let falhou = 0;
const check = (r, ok, extra = '') => {
  if (ok) { passou++; console.log(`  PASS  ${r}`); }
  else { falhou++; console.log(`  FAIL  ${r}${extra ? ' :: ' + extra : ''}`); }
};

async function esperaErro(c, nome, sql, params, trecho) {
  try {
    await c.query(sql, params);
    falhou++;
    console.log(`  FAIL  ${nome} :: não lançou erro`);
  } catch (e) {
    const bateu = !trecho || e.message.includes(trecho);
    if (bateu) { passou++; console.log(`  PASS  ${nome}`); }
    else { falhou++; console.log(`  FAIL  ${nome} :: erro inesperado: ${e.message}`); }
  }
  await c.query('rollback').catch(() => {});
}

/** Executa como o papel `anon` (usuário público, sem JWT). */
async function comoAnonimo(c, fn) {
  await c.query('set role anon');
  try { return await fn(); } finally { await c.query('reset role').catch(() => {}); }
}

async function comoUsuario(c, id, fn) {
  await c.query('set role authenticated');
  await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
  try { return await fn(); } finally {
    await c.query('reset role').catch(() => {});
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`).catch(() => {});
  }
}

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

  const migDir = path.join(ROOT, 'supabase/migrations');
  for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) {
    await c.query(fs.readFileSync(path.join(migDir, f), 'utf8'));
  }
  await c.query(fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8'));

  // anon precisa de USAGE nas funções; no Supabase isso vem por default privileges.
  await c.query('grant usage on schema public to anon');

  const uAdmin = '11111111-1111-1111-1111-111111111111';
  await c.query(`insert into auth.users (id, email) values ($1, 'admin@smgo.gov.br')`, [uAdmin]);
  await c.query(`update public.profiles set role='admin' where id=$1`, [uAdmin]);

  const secretaria = (await c.query(`select id from public.secretarias where sigla='SMGO'`)).rows[0].id;
  const form = (await c.query(`select id from public.forms where slug='projetos-em-planejamento'`)).rows[0].id;
  const bairro = (await c.query(`select id from public.bairros where nome='Tijuca'`)).rows[0].id;

  console.log('\n=== 1. Criação do link (só admin) ===');
  await comoUsuario(c, uAdmin, async () => {
    const r = await c.query(
      `insert into public.links_publicos (form_id, secretaria_id, descricao, created_by)
       values ($1,$2,'Link de teste',$3) returning token, usos`,
      [form, secretaria, uAdmin]);
    check('token gerado com 32 hex', /^[a-f0-9]{32}$/.test(r.rows[0].token), r.rows[0].token);
    check('usos começa em 0', r.rows[0].usos === 0);
  });

  const token = (await c.query(`select token from public.links_publicos limit 1`)).rows[0].token;

  console.log('\n=== 2. Anônimo NÃO acessa tabela alguma ===');
  await comoAnonimo(c, async () => {
    for (const tabela of ['submissions', 'projetos', 'links_publicos', 'profiles', 'auditoria', 'empresas']) {
      const r = await c.query(`select count(*)::int n from public.${tabela}`).catch(() => null);
      const bloqueado = r === null || r.rows[0].n === 0;
      check(`anon não lê ${tabela}`, bloqueado, r ? `leu ${r.rows[0].n} linha(s)` : '');
    }
  });

  await esperaErro(c, 'anon não insere direto em submissions',
    `set role anon; insert into public.submissions (form_id, form_version_id, dados) values ($1,$1,'{}')`,
    [form], '');
  await c.query('reset role').catch(() => {});

  console.log('\n=== 3. obter_formulario_publico ===');
  await comoAnonimo(c, async () => {
    const r = await c.query(`select public.obter_formulario_publico($1) as j`, [token]);
    const j = r.rows[0].j;
    check('devolve o schema do formulário', Array.isArray(j.schema.secoes) && j.schema.secoes.length === 7);
    check('devolve a secretaria do link', j.secretaria.sigla === 'SMGO');
    check('devolve opções de bairros', j.opcoes.bairros.length === 15, `n=${j.opcoes.bairros.length}`);
    check('devolve versão publicada', j.versao === 1);
  });

  await esperaErro(c, 'token inexistente é rejeitado',
    `select public.obter_formulario_publico('deadbeefdeadbeefdeadbeefdeadbeef')`, [], 'Link inválido');

  console.log('\n=== 4. Envio anônimo ===');
  const dados = JSON.stringify({
    secretaria_responsavel: secretaria,
    responsavel_preenchimento: 'Maria Souza',
    data_preenchimento: '2026-07-10',
    nome_projeto: 'Ponte do Canal',
    bairro: bairro,
    coordenadas: { lat: -22.92, lng: -42.82 },
    area_tematica: 'infraestrutura',
    projeto_estruturante: 'sim',
    prioridade: 'alta',
    etapa_atual: 'anteprojeto',
    existe_entrave: 'nao',
    valor_estimado: 500000,
  });

  let protocolo;
  await comoAnonimo(c, async () => {
    const r = await c.query(
      `select public.enviar_submissao_publica($1,$2::jsonb,$3,$4,$5,null) as j`,
      [token, dados, 'Maria Souza', 'maria@marica.rj.gov.br', bairro]);
    protocolo = r.rows[0].j.protocolo;
    check('protocolo gerado', /^SMGO-\d{4}-\d{6}$/.test(protocolo), protocolo);
  });

  const sub = (await c.query(
    `select status, created_by, link_publico_id, preenchido_por_nome, secretaria_id, projeto_id
       from public.submissions where protocolo=$1`, [protocolo])).rows[0];

  check("status = 'em_analise'", sub.status === 'em_analise', sub.status);
  check('created_by é nulo', sub.created_by === null);
  check('link_publico_id preenchido', !!sub.link_publico_id);
  check('nome de quem preencheu gravado', sub.preenchido_por_nome === 'Maria Souza');
  check('secretaria herdada do link', sub.secretaria_id === secretaria);
  check('NÃO criou projeto (em análise)', sub.projeto_id === null);

  const nProjetos = (await c.query(`select count(*)::int n from public.projetos`)).rows[0].n;
  check('nenhum projeto no dashboard ainda', nProjetos === 0, `n=${nProjetos}`);

  const usos = (await c.query(`select usos from public.links_publicos where token=$1`, [token])).rows[0].usos;
  check('usos incrementado', usos === 1);

  const audit = (await c.query(
    `select usuario_id, usuario_email, acao from public.auditoria where entidade='submissions'`)).rows[0];
  check('auditoria registrada sem usuario_id', audit && audit.usuario_id === null);
  check('auditoria guarda o e-mail declarado', audit?.usuario_email === 'maria@marica.rj.gov.br');

  const respostas = (await c.query(
    `select count(*)::int n from public.submission_answers sa
       join public.submissions s on s.id = sa.submission_id where s.protocolo=$1`, [protocolo])).rows[0].n;
  check('respostas projetadas em submission_answers', respostas === 12, `n=${respostas}`);

  console.log('\n=== 4b. A submissão anônima aparece na listagem ===');
  // A view fazia INNER JOIN com profiles; com created_by nulo, a submissão
  // sumiria da fila de moderação e das exportações.
  const naView = (await c.query(
    `select protocolo, anonima, autor_nome, autor_email, status
       from public.vw_submissoes_listagem where protocolo=$1`, [protocolo])).rows[0];
  check('submissão anônima visível na view', !!naView);
  check('marcada como anônima', naView?.anonima === true);
  check('autor_nome cai no nome declarado', naView?.autor_nome === 'Maria Souza');
  check('autor_email cai no e-mail declarado', naView?.autor_email === 'maria@marica.rj.gov.br');

  console.log('\n=== 5. Moderação ===');
  const subId = (await c.query(`select id from public.submissions where protocolo=$1`, [protocolo])).rows[0].id;

  await comoAnonimo(c, async () => {
    try {
      await c.query(`select public.aprovar_submissao($1)`, [subId]);
      check('anon não aprova', false, 'não lançou erro');
    } catch {
      check('anon não aprova', true);
    }
  });
  await c.query('rollback').catch(() => {});

  await comoUsuario(c, uAdmin, async () => {
    await c.query(`select public.aprovar_submissao($1)`, [subId]);
  });

  const depois = (await c.query(
    `select status, projeto_id from public.submissions where id=$1`, [subId])).rows[0];
  check("status = 'aprovado'", depois.status === 'aprovado');
  check('projeto criado só após aprovação', !!depois.projeto_id);

  const proj = (await c.query(`select nome, prioridade, latitude, secretaria_id, fase
                                 from public.projetos where id=$1`, [depois.projeto_id])).rows[0];
  check('nome promovido', proj.nome === 'Ponte do Canal');
  check('prioridade promovida', proj.prioridade === 'alta');
  check('coordenadas promovidas', Number(proj.latitude) === -22.92);
  check('secretaria do link no projeto', proj.secretaria_id === secretaria);
  check('fase = planejamento', proj.fase === 'planejamento');

  console.log('\n=== 6. Link revogado / expirado / esgotado ===');
  await c.query(`update public.links_publicos set ativo=false where token=$1`, [token]);
  await esperaErro(c, 'link revogado é rejeitado no envio',
    `select public.enviar_submissao_publica($1,$2::jsonb,'X','x@y.com',null,null)`, [token, dados], 'revogado');
  await esperaErro(c, 'link revogado é rejeitado na leitura',
    `select public.obter_formulario_publico($1)`, [token], 'revogado');
  await c.query(`update public.links_publicos set ativo=true where token=$1`, [token]);

  await c.query(`update public.links_publicos set expira_em = now() - interval '1 day' where token=$1`, [token]);
  await esperaErro(c, 'link expirado é rejeitado',
    `select public.obter_formulario_publico($1)`, [token], 'expirou');
  await c.query(`update public.links_publicos set expira_em = null where token=$1`, [token]);

  await c.query(`update public.links_publicos set max_usos = 1 where token=$1`, [token]);
  await esperaErro(c, 'limite de envios esgotado é rejeitado',
    `select public.enviar_submissao_publica($1,$2::jsonb,'X','x@y.com',null,null)`, [token, dados], 'limite');
  await c.query(`update public.links_publicos set max_usos = null where token=$1`, [token]);

  console.log('\n=== 7. Validação de entrada no envio ===');
  await esperaErro(c, 'e-mail inválido é rejeitado',
    `select public.enviar_submissao_publica($1,$2::jsonb,'X','nao-eh-email',null,null)`, [token, dados], 'E-mail inválido');
  // Nome/e-mail agora são OPCIONAIS: envio sem identificação é aceito.
  try {
    const r = (await c.query(
      `select public.enviar_submissao_publica($1,$2::jsonb,'','',null,null) as r`, [token, dados])).rows[0].r;
    check('nome/e-mail vazios são aceitos (opcional)', !!r.protocolo, JSON.stringify(r));
  } catch (e) {
    check('nome/e-mail vazios são aceitos (opcional)', false, e.message);
  }
  await c.query('rollback').catch(() => {});
  await esperaErro(c, 'dados vazios são rejeitados',
    `select public.enviar_submissao_publica($1,'{}'::jsonb,'X','x@y.com',null,null)`, [token], 'Nenhuma resposta');

  console.log('\n=== 8. Devolução ===');
  await comoAnonimo(c, async () => {
    const r = await c.query(`select public.enviar_submissao_publica($1,$2::jsonb,$3,$4,null,null) as j`,
      [token, dados, 'Joao', 'joao@marica.rj.gov.br']);
    protocolo = r.rows[0].j.protocolo;
  });
  const sub2 = (await c.query(`select id from public.submissions where protocolo=$1`, [protocolo])).rows[0].id;

  await comoUsuario(c, uAdmin, async () => {
    await c.query(`select public.devolver_submissao($1, $2)`, [sub2, 'Coordenadas incorretas.']);
  });
  const dev = (await c.query(`select status, motivo_devolucao, projeto_id from public.submissions where id=$1`, [sub2])).rows[0];
  check("status = 'devolvido'", dev.status === 'devolvido');
  check('motivo gravado', dev.motivo_devolucao === 'Coordenadas incorretas.');
  check('devolvida NÃO cria projeto', dev.projeto_id === null);

  const totalProjetos = (await c.query(`select count(*)::int n from public.projetos`)).rows[0].n;
  check('só 1 projeto (o aprovado)', totalProjetos === 1, `n=${totalProjetos}`);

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
