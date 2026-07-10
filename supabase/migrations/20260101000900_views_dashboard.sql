-- =============================================================================
-- SMGO :: 09 :: Views de leitura para dashboard e listagens
--
-- IMPORTANTE: toda view usa `security_invoker = true`.
-- Por padrão, uma view no Postgres executa com os privilégios do seu DONO, o
-- que faria as políticas de RLS das tabelas-base serem ignoradas — um vazamento
-- silencioso. Com security_invoker, o RLS do usuário que consulta é aplicado.
--
-- NOTA: cada view é derrubada antes de ser criada. `create or replace view` não
-- permite REMOVER colunas — se uma migration posterior acrescentar colunas
-- (como a 20260102 faz em vw_submissoes_listagem), reaplicar este arquivo
-- falharia com `42P16: cannot drop columns from view`.
-- =============================================================================

-- Projetos sem atualização há mais de N dias. Constante única, referenciada
-- pelas views abaixo para não divergirem entre si.
create or replace function public.dias_sem_atualizacao_limite()
returns int
language sql
immutable
as $$ select 30; $$;

-- -----------------------------------------------------------------------------
-- Listagem principal de projetos (tela de Projetos + exportações)
-- -----------------------------------------------------------------------------
drop view if exists public.vw_projetos_listagem;
create or replace view public.vw_projetos_listagem
with (security_invoker = true) as
select
  p.id,
  p.codigo,
  p.nome,
  p.objetivo,
  p.fase,
  p.risco,
  p.prioridade,
  p.situacao_cronograma,
  p.estruturante,
  p.area_tematica,
  p.endereco,
  p.latitude,
  p.longitude,
  p.percentual_desenvolvimento,
  p.percentual_fisico,
  p.percentual_financeiro,
  p.valor_estimado,
  p.valor_orcado,
  p.valor_contratado,
  p.valor_executado,
  p.dias_atraso,
  p.data_inicio,
  p.data_prevista_conclusao,
  p.ultima_atualizacao,
  p.created_at,
  extract(year from p.created_at)::int as ano,

  s.id    as secretaria_id,
  s.nome  as secretaria_nome,
  s.sigla as secretaria_sigla,

  e.id           as empresa_id,
  e.razao_social as empresa_nome,
  e.cnpj         as empresa_cnpj,

  b.id   as bairro_id,
  b.nome as bairro_nome,

  r.id            as responsavel_id,
  r.nome_completo as responsavel_nome,

  (p.dias_atraso > 0) as atrasado,
  (p.ultima_atualizacao < now() - make_interval(days => public.dias_sem_atualizacao_limite()))
    as sem_atualizacao,

  (select count(*) from public.arquivos a
    where a.projeto_id = p.id and a.deleted_at is null) as total_arquivos,
  (select count(*) from public.comentarios c
    where c.projeto_id = p.id and c.deleted_at is null) as total_comentarios
from public.projetos p
left join public.secretarias  s on s.id = p.secretaria_id
left join public.empresas     e on e.id = p.empresa_id
left join public.bairros      b on b.id = p.bairro_id
left join public.profiles     r on r.id = p.responsavel_id
where p.ativo;

-- -----------------------------------------------------------------------------
-- Cards do dashboard (linha única)
-- -----------------------------------------------------------------------------
drop view if exists public.vw_dashboard_resumo;
create or replace view public.vw_dashboard_resumo
with (security_invoker = true) as
select
  (select count(*) from public.submissions where status <> 'rascunho') as total_submissoes,
  (select count(*) from public.submissions where status = 'rascunho')  as total_rascunhos,
  (select count(*) from public.projetos where ativo)                   as total_projetos,

  count(*) filter (where p.fase = 'planejamento') as em_planejamento,
  count(*) filter (where p.fase = 'licitacao')    as em_licitacao,
  count(*) filter (where p.fase = 'execucao')     as em_execucao,
  count(*) filter (where p.fase = 'concluido')    as concluidos,
  count(*) filter (where p.fase = 'paralisado')   as paralisados,

  count(*) filter (where p.dias_atraso > 0) as atrasados,
  count(*) filter (where p.risco = 'alto')  as risco_alto,
  count(*) filter (
    where p.ultima_atualizacao < now() - make_interval(days => public.dias_sem_atualizacao_limite())
  ) as sem_atualizacao,

  count(distinct p.secretaria_id) as total_secretarias_ativas,
  count(distinct p.empresa_id)    as total_empresas_ativas,

  coalesce(sum(p.valor_estimado),   0) as valor_total_estimado,
  coalesce(sum(p.valor_contratado), 0) as valor_total_contratado,
  coalesce(sum(p.valor_executado),  0) as valor_total_executado,

  round(coalesce(avg(p.percentual_fisico)     filter (where p.fase = 'execucao'), 0), 2) as media_execucao_fisica,
  round(coalesce(avg(p.percentual_financeiro) filter (where p.fase = 'execucao'), 0), 2) as media_execucao_financeira,
  round(coalesce((select avg(percentual_preenchimento) from public.submissions), 0), 2)  as media_preenchimento
from public.projetos p
where p.ativo;

-- -----------------------------------------------------------------------------
-- Agregações para os gráficos
-- -----------------------------------------------------------------------------
drop view if exists public.vw_projetos_por_secretaria;
create or replace view public.vw_projetos_por_secretaria
with (security_invoker = true) as
select
  s.id    as secretaria_id,
  s.nome  as secretaria,
  s.sigla,
  count(p.id)                                        as total,
  count(p.id) filter (where p.fase = 'planejamento') as planejamento,
  count(p.id) filter (where p.fase = 'licitacao')    as licitacao,
  count(p.id) filter (where p.fase = 'execucao')     as execucao,
  count(p.id) filter (where p.fase = 'concluido')    as concluido,
  count(p.id) filter (where p.dias_atraso > 0)       as atrasados,
  coalesce(sum(p.valor_contratado), 0)               as valor_contratado,
  round(coalesce(avg(p.percentual_fisico), 0), 2)    as media_fisico
from public.secretarias s
left join public.projetos p on p.secretaria_id = s.id and p.ativo
where s.ativo
group by s.id, s.nome, s.sigla;

drop view if exists public.vw_projetos_por_fase;
create or replace view public.vw_projetos_por_fase
with (security_invoker = true) as
select p.fase, count(*) as total
from public.projetos p
where p.ativo
group by p.fase;

drop view if exists public.vw_projetos_por_bairro;
create or replace view public.vw_projetos_por_bairro
with (security_invoker = true) as
select
  b.id   as bairro_id,
  b.nome as bairro,
  count(p.id) as total,
  count(p.id) filter (where p.dias_atraso > 0) as atrasados
from public.bairros b
join public.projetos p on p.bairro_id = b.id and p.ativo
group by b.id, b.nome;

drop view if exists public.vw_projetos_por_risco;
create or replace view public.vw_projetos_por_risco
with (security_invoker = true) as
select p.risco, count(*) as total
from public.projetos p
where p.ativo
group by p.risco;

-- Evolução mensal dos últimos 12 meses, com meses vazios preenchidos com zero
-- (senão o gráfico de linha "pula" períodos sem submissão).
drop view if exists public.vw_evolucao_mensal;
create or replace view public.vw_evolucao_mensal
with (security_invoker = true) as
with meses as (
  select generate_series(
    date_trunc('month', now()) - interval '11 months',
    date_trunc('month', now()),
    interval '1 month'
  ) as mes
)
select
  m.mes::date as mes,
  to_char(m.mes, 'YYYY-MM') as competencia,
  count(distinct p.id) as projetos_criados,
  count(distinct sub.id) as submissoes_enviadas
from meses m
left join public.projetos p
       on date_trunc('month', p.created_at) = m.mes and p.ativo
left join public.submissions sub
       on date_trunc('month', sub.submitted_at) = m.mes and sub.status <> 'rascunho'
group by m.mes
order by m.mes;

drop view if exists public.vw_ranking_secretarias;
create or replace view public.vw_ranking_secretarias
with (security_invoker = true) as
select
  s.id, s.nome, s.sigla,
  count(p.id) as total_projetos,
  coalesce(sum(p.valor_contratado), 0) as valor_total,
  round(coalesce(avg(p.percentual_fisico), 0), 2) as media_execucao,
  count(p.id) filter (where p.dias_atraso > 0) as atrasados,
  -- Taxa de conclusão em pontos percentuais.
  case
    when count(p.id) = 0 then 0
    else round(count(p.id) filter (where p.fase = 'concluido')::numeric * 100 / count(p.id), 2)
  end as taxa_conclusao
from public.secretarias s
left join public.projetos p on p.secretaria_id = s.id and p.ativo
where s.ativo
group by s.id, s.nome, s.sigla
order by total_projetos desc, valor_total desc;

drop view if exists public.vw_ranking_empresas;
create or replace view public.vw_ranking_empresas
with (security_invoker = true) as
select
  e.id, e.razao_social, e.cnpj,
  count(p.id) as total_obras,
  coalesce(sum(p.valor_contratado), 0) as valor_total,
  round(coalesce(avg(p.percentual_fisico), 0), 2) as media_execucao,
  count(p.id) filter (where p.dias_atraso > 0) as obras_atrasadas
from public.empresas e
join public.projetos p on p.empresa_id = e.id and p.ativo
where e.ativo
group by e.id, e.razao_social, e.cnpj
order by total_obras desc, valor_total desc;

-- Só o necessário para os marcadores do mapa.
drop view if exists public.vw_projetos_mapa;
create or replace view public.vw_projetos_mapa
with (security_invoker = true) as
select
  p.id,
  p.codigo,
  p.nome,
  p.latitude,
  p.longitude,
  p.fase,
  p.risco,
  coalesce(p.percentual_fisico, p.percentual_desenvolvimento, 0) as percentual,
  p.ultima_atualizacao,
  s.sigla as secretaria_sigla,
  s.nome  as secretaria_nome
from public.projetos p
left join public.secretarias s on s.id = p.secretaria_id
where p.ativo
  and p.latitude is not null
  and p.longitude is not null;

-- -----------------------------------------------------------------------------
-- Submissões com contexto (área do usuário e tela admin)
-- -----------------------------------------------------------------------------
drop view if exists public.vw_submissoes_listagem;
create or replace view public.vw_submissoes_listagem
with (security_invoker = true) as
select
  sub.id,
  sub.protocolo,
  sub.status,
  sub.percentual_preenchimento,
  sub.created_at,
  sub.updated_at,
  sub.submitted_at,
  sub.created_by,

  f.id   as form_id,
  f.nome as form_nome,
  f.slug as form_slug,

  fv.versao as form_versao,

  p.id     as projeto_id,
  p.codigo as projeto_codigo,
  p.nome   as projeto_nome,

  s.nome as secretaria_nome,
  s.sigla as secretaria_sigla,

  pr.nome_completo as autor_nome,
  pr.email         as autor_email
from public.submissions sub
join public.forms         f  on f.id  = sub.form_id
join public.form_versions fv on fv.id = sub.form_version_id
join public.profiles      pr on pr.id = sub.created_by
left join public.projetos    p on p.id = sub.projeto_id
left join public.secretarias s on s.id = sub.secretaria_id;
