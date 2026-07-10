/**
 * Testa o comportamento do banco (triggers, versionamento, RLS) num Postgres
 * embarcado, sem Docker. Não faz parte do runtime da aplicação.
 *
 *   node scripts/dev/test-database.mjs
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pgtest');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55433,
  persistent: false,
});

let passed = 0;
let failed = 0;

function check(nome, condicao, extra = '') {
  if (condicao) {
    passed++;
    console.log(`  PASS  ${nome}`);
  } else {
    failed++;
    console.log(`  FAIL  ${nome}${extra ? ' :: ' + extra : ''}`);
  }
}

/** Espera que a query lance, e que a mensagem contenha `trecho`. */
async function esperaErro(client, nome, sql, trecho) {
  try {
    await client.query(sql);
    failed++;
    console.log(`  FAIL  ${nome} :: não lançou erro`);
  } catch (e) {
    const bateu = !trecho || e.message.includes(trecho);
    if (bateu) {
      passed++;
      console.log(`  PASS  ${nome}`);
    } else {
      failed++;
      console.log(`  FAIL  ${nome} :: erro inesperado: ${e.message}`);
    }
  }
}

/** Executa `fn` no contexto de um usuário autenticado (aplica RLS). */
async function comoUsuario(client, userId, fn) {
  await client.query('set role authenticated');
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);
  try {
    return await fn();
  } finally {
    await client.query('reset role');
    await client.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase('smgo');

  const c = pg.getPgClient('smgo');
  await c.connect();

  // ---- setup -------------------------------------------------------------
  await c.query(fs.readFileSync(path.join(ROOT, 'scripts/dev/supabase-shim.sql'), 'utf8'));
  const migDir = path.join(ROOT, 'supabase/migrations');
  for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) {
    await c.query(fs.readFileSync(path.join(migDir, f), 'utf8'));
  }
  await c.query(fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8'));

  console.log('\n=== 1. Formulários oficiais ===');
  const forms = await c.query(`
    select f.slug, fv.versao, fv.status, fv.schema_snapshot is not null as tem_snapshot,
           (select count(*) from public.form_sections s where s.form_version_id = fv.id) as secoes,
           (select count(*) from public.form_fields ff where ff.form_version_id = fv.id) as campos
      from public.forms f
      join public.form_versions fv on fv.form_id = f.id
     order by f.ordem`);

  check('3 formulários publicados', forms.rows.length === 3, JSON.stringify(forms.rows.map(r => r.slug)));
  check('todos na versão 1 publicada', forms.rows.every((r) => r.versao === 1 && r.status === 'publicada'));
  check('todos com schema_snapshot congelado', forms.rows.every((r) => r.tem_snapshot));

  const planej = forms.rows.find((r) => r.slug === 'projetos-em-planejamento');
  const licit  = forms.rows.find((r) => r.slug === 'projetos-em-licitacao');
  const exec   = forms.rows.find((r) => r.slug === 'obras-em-execucao');
  check('Form 01 tem 7 seções',  Number(planej.secoes) === 7, `secoes=${planej.secoes}`);
  check('Form 02 tem 8 seções',  Number(licit.secoes) === 8,  `secoes=${licit.secoes}`);
  check('Form 03 tem 10 seções', Number(exec.secoes) === 10,  `secoes=${exec.secoes}`);

  const opts = await c.query(`
    select count(*)::int as n from public.form_field_options fo
      join public.form_fields ff on ff.id = fo.form_field_id
      join public.forms f on f.id = (select form_id from public.form_versions where id = ff.form_version_id)
     where f.slug = 'projetos-em-planejamento' and ff.chave = 'tipos_entrave'`);
  check('12 tipos de entrave preservados', opts.rows[0].n === 12, `n=${opts.rows[0].n}`);

  const livre = await c.query(`
    select permite_texto_livre from public.form_field_options fo
      join public.form_fields ff on ff.id = fo.form_field_id
     where ff.chave = 'area_tematica' and fo.valor = 'outro'`);
  check('opção "Outro" permite texto livre', livre.rows[0]?.permite_texto_livre === true);

  console.log('\n=== 2. Validações de domínio ===');
  await esperaErro(c, 'CNPJ com DV inválido é rejeitado',
    `insert into public.empresas (razao_social, cnpj) values ('X', '11111111111111')`,
    'empresas_cnpj_valido');

  await esperaErro(c, 'coordenada solta (só latitude) é rejeitada',
    `insert into public.projetos (nome, latitude) values ('X', -22.9)`,
    'projetos_coordenadas_par');

  await esperaErro(c, 'percentual > 100 é rejeitado',
    `insert into public.projetos (nome, percentual_fisico) values ('X', 101)`,
    'projetos_pct_fisico_range');

  console.log('\n=== 3. Provisionamento de usuário ===');
  const uAdmin = '11111111-1111-1111-1111-111111111111';
  const uJoao  = '22222222-2222-2222-2222-222222222222';
  const uMaria = '33333333-3333-3333-3333-333333333333';

  await c.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
      ($1, 'admin@smgo.gov.br', '{"nome_completo":"Admin","role":"admin"}'),
      ($2, 'joao@smgo.gov.br',  '{"nome_completo":"João"}'),
      ($3, 'maria@smgo.gov.br', '{"nome_completo":"Maria"}')`,
    [uAdmin, uJoao, uMaria]);

  const perfis = await c.query('select id, role from public.profiles order by email');
  check('profile criado automaticamente para os 3', perfis.rows.length === 3);
  check('role NÃO é herdado de raw_user_meta_data (anti-escalada)',
    perfis.rows.every((r) => r.role === 'usuario'));

  // Elevação explícita, como faz a rota administrativa com service_role.
  const secretaria = (await c.query(`select id from public.secretarias where sigla = 'SMGO'`)).rows[0].id;
  await c.query(`update public.profiles set role = 'admin' where id = $1`, [uAdmin]);
  await c.query(`update public.profiles set secretaria_id = $1 where id in ($2, $3)`, [secretaria, uJoao, uMaria]);

  console.log('\n=== 4. Escalada de privilégio bloqueada ===');
  await comoUsuario(c, uJoao, async () => {
    await esperaErro(c, 'usuário não consegue se promover a admin',
      `update public.profiles set role = 'admin' where id = '${uJoao}'`,
      'Alteração de papel não permitida');
    // Precisa ser uma mudança real de valor: o trigger compara OLD com NEW.
    await esperaErro(c, 'usuário não consegue alterar o próprio status',
      `update public.profiles set status = 'bloqueado' where id = '${uJoao}'`,
      'Alteração de status não permitida');
    await esperaErro(c, 'usuário não consegue trocar de secretaria',
      `update public.profiles set secretaria_id = null where id = '${uJoao}'`,
      'Alteração de secretaria não permitida');

    // Editar o próprio nome continua permitido.
    const ok = await c.query(
      `update public.profiles set nome_completo = 'João S.' where id = '${uJoao}'`);
    check('usuário edita o próprio nome', ok.rowCount === 1);
  });

  console.log('\n=== 5. Rascunho, projeção e percentual ===');
  const versaoPlanej = (await c.query(
    `select fv.id from public.form_versions fv
       join public.forms f on f.id = fv.form_id
      where f.slug = 'projetos-em-planejamento' and fv.status = 'publicada'`)).rows[0].id;

  const bairro = (await c.query(`select id from public.bairros where nome = 'Tijuca'`)).rows[0].id;

  let subId;
  await comoUsuario(c, uJoao, async () => {
    const r = await c.query(
      `insert into public.submissions (form_id, form_version_id, created_by, secretaria_id, bairro_id, dados)
       select f.id, $1, $2, $3, $4, $5::jsonb
         from public.forms f where f.slug = 'projetos-em-planejamento'
       returning id, protocolo, status`,
      [versaoPlanej, uJoao, secretaria, bairro, JSON.stringify({
        secretaria_responsavel: secretaria,
        responsavel_preenchimento: 'João da Silva',
        data_preenchimento: '2026-03-01',
        nome_projeto: 'Requalificação da Praça Central',
      })]);
    subId = r.rows[0].id;
    check('protocolo gerado automaticamente', /^SMGO-\d{4}-\d{6}$/.test(r.rows[0].protocolo), r.rows[0].protocolo);
    check('nasce como rascunho', r.rows[0].status === 'rascunho');
  });

  const answers = await c.query(
    `select chave, tipo, valor_texto, valor_data from public.submission_answers
      where submission_id = $1 order by chave`, [subId]);
  check('respostas projetadas em submission_answers', answers.rows.length === 4, `n=${answers.rows.length}`);
  const dataAns = answers.rows.find((r) => r.chave === 'data_preenchimento');
  check('data projetada na coluna tipada valor_data', dataAns?.valor_data instanceof Date);
  const nomeAns = answers.rows.find((r) => r.chave === 'nome_projeto');
  check('texto projetado em valor_texto', nomeAns?.valor_texto === 'Requalificação da Praça Central');

  const pct = (await c.query('select percentual_preenchimento from public.submissions where id = $1', [subId])).rows[0];
  // Obrigatórios do form 01: secretaria_responsavel, responsavel_preenchimento,
  // data_preenchimento, nome_projeto, area_tematica, projeto_estruturante,
  // prioridade, etapa_atual, existe_entrave  => 9; preenchidos 4 => 44.44%
  check('percentual de preenchimento calculado', Number(pct.percentual_preenchimento) === 44.44,
    `pct=${pct.percentual_preenchimento}`);

  console.log('\n=== 6. Envio: promoção para projeto ===');
  await comoUsuario(c, uJoao, async () => {
    await c.query(
      `update public.submissions
          set dados = $2::jsonb, status = 'enviado', submitted_at = now()
        where id = $1`,
      [subId, JSON.stringify({
        secretaria_responsavel: secretaria,
        responsavel_preenchimento: 'João da Silva',
        data_preenchimento: '2026-03-01',
        nome_projeto: 'Requalificação da Praça Central',
        objetivo_projeto: 'Revitalizar a praça e o entorno.',
        endereco_referencia: 'Rua das Flores, s/n',
        bairro: bairro,
        coordenadas: { lat: -22.9068, lng: -43.1729 },
        area_tematica: 'infraestrutura',
        projeto_estruturante: 'sim',
        prioridade: 'muito_alta',
        etapa_atual: 'projeto_basico',
        percentual_desenvolvimento: 35.5,
        valor_estimado: 1250000.5,
        existe_entrave: 'sim',
        tipos_entrave: ['desapropriacao', 'licenciamento'],
        descricao_pendencias: 'Aguardando decreto de desapropriação.',
      })]);
  });

  const proj = (await c.query(`
    select p.* from public.projetos p
      join public.submissions s on s.projeto_id = p.id where s.id = $1`, [subId])).rows[0];

  check('projeto criado no envio', !!proj);
  check('código do projeto gerado', /^SMGO-\d{5}$/.test(proj.codigo), proj.codigo);
  check('nome promovido', proj.nome === 'Requalificação da Praça Central');
  check('objetivo promovido', proj.objetivo === 'Revitalizar a praça e o entorno.');
  check('prioridade promovida (enum)', proj.prioridade === 'muito_alta');
  check('estruturante promovido ("sim" -> true)', proj.estruturante === true);
  check('area_tematica promovida', proj.area_tematica === 'infraestrutura');
  check('percentual promovido', Number(proj.percentual_desenvolvimento) === 35.5);
  check('valor estimado promovido', Number(proj.valor_estimado) === 1250000.5);
  check('coordenadas explodidas em lat/lng',
    Number(proj.latitude) === -22.9068 && Number(proj.longitude) === -43.1729);
  check('fase definida pelo fase_alvo do formulário', proj.fase === 'planejamento');
  check('secretaria herdada da submissão', proj.secretaria_id === secretaria);

  const multi = (await c.query(
    `select valor_json from public.submission_answers where submission_id = $1 and chave = 'tipos_entrave'`,
    [subId])).rows[0];
  check('checkbox multi-seleção projetado em valor_json',
    JSON.stringify(multi.valor_json) === JSON.stringify(['desapropriacao', 'licenciamento']));

  const evento = await c.query(`select * from public.projeto_eventos where projeto_id = $1`, [proj.id]);
  check('evento de timeline registrado', evento.rows.length === 1);

  const notif = await c.query(`select * from public.notificacoes where tipo = 'formulario_enviado'`);
  check('notificação de envio criada (broadcast admin)',
    notif.rows.length === 1 && notif.rows[0].usuario_id === null);

  console.log('\n=== 7. Histórico e auditoria ===');
  const hist = await c.query(
    `select count(*)::int as n from public.historico where tabela = 'submissions' and registro_id = $1`, [subId]);
  check('histórico registrado para a submissão', hist.rows[0].n > 0, `n=${hist.rows[0].n}`);

  const histCampo = await c.query(
    `select campo, valor_antigo, valor_novo from public.historico
      where tabela='submissions' and registro_id=$1 and acao='update' and campo='status'`, [subId]);
  check('diff campo-a-campo do status', histCampo.rows[0]?.valor_antigo === 'rascunho'
    && histCampo.rows[0]?.valor_novo === 'enviado');

  await comoUsuario(c, uJoao, async () => {
    await esperaErro(c, 'histórico é append-only (UPDATE negado)',
      `update public.historico set campo = 'hack' where tabela = 'submissions'`,
      'permission denied');
    await esperaErro(c, 'histórico é append-only (DELETE negado)',
      `delete from public.historico`, 'permission denied');
  });

  console.log('\n=== 8. Imutabilidade da versão publicada ===');
  await esperaErro(c, 'não é possível editar campo de versão publicada',
    `update public.form_fields set label = 'Hackeado' where form_version_id = '${versaoPlanej}'`,
    'não pode ser alterada');

  await esperaErro(c, 'não é possível adicionar seção em versão publicada',
    `insert into public.form_sections (form_version_id, ordem, titulo)
     values ('${versaoPlanej}', 99, 'Nova')`,
    'não pode ser alterada');

  await esperaErro(c, 'versão publicada não volta a rascunho',
    `update public.form_versions set status = 'rascunho' where id = '${versaoPlanej}'`,
    'imutável');

  console.log('\n=== 9. Versionamento preserva respostas antigas ===');
  await comoUsuario(c, uAdmin, async () => {
    const nova = await c.query(`select public.publicar_versao_formulario($1, 'v2 de teste') as id`, [versaoPlanej])
      .catch(async () => {
        // v1 já está publicada: cria um rascunho v2 e publica.
        return null;
      });
    check('publicar versão já publicada é rejeitado', nova === null || nova.rows[0].id === null);
  });

  // Cria manualmente a v2 (clone), publica, e confere que a v1 sobrevive.
  const formPlanejId = (await c.query(
    `select id from public.forms where slug = 'projetos-em-planejamento'`)).rows[0].id;
  const v2 = (await c.query(
    `insert into public.form_versions (form_id, versao, status) values ($1, 2, 'rascunho') returning id`,
    [formPlanejId])).rows[0].id;
  const sec2 = (await c.query(
    `insert into public.form_sections (form_version_id, ordem, titulo) values ($1, 0, 'Nova Seção') returning id`,
    [v2])).rows[0].id;
  await c.query(
    `insert into public.form_fields (form_section_id, form_version_id, ordem, chave, label, tipo, obrigatorio)
     values ($1, $2, 0, 'campo_novo', 'Campo Novo', 'texto', true)`, [sec2, v2]);

  await comoUsuario(c, uAdmin, async () => {
    await c.query(`select public.publicar_versao_formulario($1, 'Versão 2')`, [v2]);
  });

  const versoes = await c.query(
    `select versao, status from public.form_versions where form_id = $1 order by versao`, [formPlanejId]);
  check('v1 arquivada, v2 publicada, v3 rascunho aberto',
    versoes.rows.length === 3 &&
    versoes.rows[0].status === 'arquivada' &&
    versoes.rows[1].status === 'publicada' &&
    versoes.rows[2].status === 'rascunho',
    JSON.stringify(versoes.rows));

  const subPreservada = (await c.query(
    `select form_version_id, dados ->> 'nome_projeto' as nome from public.submissions where id = $1`, [subId])).rows[0];
  check('submissão antiga continua apontando para a v1', subPreservada.form_version_id === versaoPlanej);
  check('respostas da v1 intactas após publicar v2',
    subPreservada.nome === 'Requalificação da Praça Central');

  const snapV1 = (await c.query(
    `select schema_snapshot from public.form_versions where id = $1`, [versaoPlanej])).rows[0].schema_snapshot;
  check('snapshot da v1 permanece legível', Array.isArray(snapV1.secoes) && snapV1.secoes.length === 7);
  check('ordem das seções é numérica no snapshot',
    snapV1.secoes.map((s) => s.ordem).join(',') === '0,1,2,3,4,5,6');

  console.log('\n=== 10. RLS ===');
  await comoUsuario(c, uMaria, async () => {
    const vis = await c.query('select id from public.submissions');
    check('Maria NÃO vê a submissão de João', vis.rows.length === 0);

    const projs = await c.query('select id from public.projetos');
    check('Maria vê projetos da própria secretaria (leitura p/ vínculo)', projs.rows.length === 1);

    const audit = await c.query('select id from public.auditoria');
    check('Maria NÃO vê a auditoria', audit.rows.length === 0);

    const fv = await c.query(`select id from public.form_versions where status <> 'publicada'`);
    check('Maria NÃO vê versões não publicadas', fv.rows.length === 0);
  });

  await comoUsuario(c, uAdmin, async () => {
    const vis = await c.query('select id from public.submissions');
    check('Admin vê todas as submissões', vis.rows.length === 1);
    const fv = await c.query('select id from public.form_versions');
    check('Admin vê todas as versões', fv.rows.length >= 3);
  });

  await comoUsuario(c, uJoao, async () => {
    // Um UPDATE barrado pelo USING de uma policy NÃO lança erro: ele
    // simplesmente não encontra linhas. A aplicação precisa checar rowCount.
    const r = await c.query(
      `update public.submissions set dados = '{}'::jsonb where id = '${subId}'`);
    check('usuário não edita submissão já enviada (0 linhas afetadas)', r.rowCount === 0);

    const rd = await c.query(`delete from public.submissions where id = '${subId}'`);
    check('usuário não apaga submissão enviada (0 linhas afetadas)', rd.rowCount === 0);
  });

  const intacta = (await c.query(
    `select dados ->> 'nome_projeto' as nome from public.submissions where id = $1`, [subId])).rows[0];
  check('dados da submissão enviada permanecem intactos',
    intacta.nome === 'Requalificação da Praça Central');

  console.log('\n=== 11. Dashboard ===');
  const resumo = (await c.query('select * from public.vw_dashboard_resumo')).rows[0];
  check('vw_dashboard_resumo responde', Number(resumo.total_projetos) === 1);
  check('conta submissões enviadas', Number(resumo.total_submissoes) === 1);
  check('conta projetos em planejamento', Number(resumo.em_planejamento) === 1);

  const mapa = await c.query('select * from public.vw_projetos_mapa');
  check('projeto georreferenciado aparece no mapa', mapa.rows.length === 1);

  const evol = await c.query('select * from public.vw_evolucao_mensal');
  check('evolução mensal traz 12 meses', evol.rows.length === 12, `n=${evol.rows.length}`);

  const rank = await c.query('select * from public.vw_ranking_secretarias limit 1');
  check('ranking de secretarias responde', rank.rows.length === 1);

  await c.end();
  await pg.stop();

  console.log(`\n=================================`);
  console.log(`  ${passed} passaram, ${failed} falharam`);
  console.log(`=================================`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (e) => {
  try { await pg.stop(); } catch {}
  console.error('\nERRO FATAL:', e.message);
  console.error(e.stack);
  process.exit(1);
});
