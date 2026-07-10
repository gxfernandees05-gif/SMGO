-- =============================================================================
-- SMGO :: 04 :: Projetos / Obras
--
-- Um projeto é a entidade de longa duração. Os três formulários oficiais são
-- *relatórios de fase* sobre ele: planejamento -> licitação -> execução.
-- As colunas abaixo são a projeção consolidada da submissão mais recente de
-- cada fase (mantida pelo trigger em `20260101000900`), o que mantém o
-- dashboard e os filtros rápidos sem varrer jsonb.
-- =============================================================================

create sequence if not exists public.projeto_codigo_seq;

create table if not exists public.projetos (
  id             uuid primary key default gen_random_uuid(),
  codigo         text not null default 'SMGO-' || lpad(nextval('public.projeto_codigo_seq')::text, 5, '0'),

  nome           text not null,
  objetivo       text,

  secretaria_id  uuid references public.secretarias   (id) on delete restrict,
  departamento_id uuid references public.departamentos (id) on delete set null,
  empresa_id     uuid references public.empresas      (id) on delete set null,
  bairro_id      uuid references public.bairros       (id) on delete set null,
  responsavel_id uuid references public.profiles      (id) on delete set null,

  endereco       text,
  latitude       numeric(10, 7),
  longitude      numeric(10, 7),

  area_tematica  text,
  estruturante   boolean not null default false,
  prioridade     public.prioridade,
  fase           public.projeto_fase not null default 'planejamento',
  risco          public.nivel_risco  not null default 'nenhum',
  situacao_cronograma public.situacao_cronograma,

  -- Percentuais 0..100
  percentual_desenvolvimento numeric(5, 2),
  percentual_fisico          numeric(5, 2),
  percentual_financeiro      numeric(5, 2),

  valor_estimado   numeric(16, 2),
  valor_orcado     numeric(16, 2),
  valor_contratado numeric(16, 2),
  valor_executado  numeric(16, 2),
  valor_aditivos   numeric(16, 2),

  data_inicio             date,
  data_prevista_conclusao date,
  data_conclusao          date,
  dias_atraso             int not null default 0,

  ultima_atualizacao timestamptz not null default now(),
  ativo      boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint projetos_codigo_unico unique (codigo),

  constraint projetos_pct_desenvolvimento_range
    check (percentual_desenvolvimento is null or percentual_desenvolvimento between 0 and 100),
  constraint projetos_pct_fisico_range
    check (percentual_fisico is null or percentual_fisico between 0 and 100),
  constraint projetos_pct_financeiro_range
    check (percentual_financeiro is null or percentual_financeiro between 0 and 100),

  constraint projetos_valores_nao_negativos check (
    coalesce(valor_estimado, 0)   >= 0 and
    coalesce(valor_orcado, 0)     >= 0 and
    coalesce(valor_contratado, 0) >= 0 and
    coalesce(valor_executado, 0)  >= 0 and
    coalesce(valor_aditivos, 0)   >= 0
  ),

  constraint projetos_dias_atraso_nao_negativo check (dias_atraso >= 0),

  -- Coordenadas: ou ambas presentes, ou ambas ausentes.
  constraint projetos_coordenadas_par check (
    (latitude is null and longitude is null) or
    (latitude is not null and longitude is not null)
  ),
  constraint projetos_latitude_range  check (latitude  is null or latitude  between  -90 and  90),
  constraint projetos_longitude_range check (longitude is null or longitude between -180 and 180),

  constraint projetos_conclusao_apos_inicio check (
    data_inicio is null or data_prevista_conclusao is null
    or data_prevista_conclusao >= data_inicio
  )
);

-- -----------------------------------------------------------------------------
-- Índices para os filtros da tela de Projetos e agregações do dashboard
-- -----------------------------------------------------------------------------
create index if not exists projetos_fase_idx          on public.projetos (fase)          where ativo;
create index if not exists projetos_secretaria_idx    on public.projetos (secretaria_id) where ativo;
create index if not exists projetos_empresa_idx       on public.projetos (empresa_id)    where ativo;
create index if not exists projetos_bairro_idx        on public.projetos (bairro_id)     where ativo;
create index if not exists projetos_risco_idx         on public.projetos (risco)         where ativo and risco <> 'nenhum';
create index if not exists projetos_prioridade_idx    on public.projetos (prioridade)    where ativo;
create index if not exists projetos_responsavel_idx   on public.projetos (responsavel_id);
create index if not exists projetos_ultima_atz_idx    on public.projetos (ultima_atualizacao desc);
create index if not exists projetos_created_at_idx    on public.projetos (created_at desc);

-- "Projetos atrasados" é um card do dashboard: índice parcial dedicado.
create index if not exists projetos_atrasados_idx on public.projetos (dias_atraso desc)
  where ativo and dias_atraso > 0;

-- O filtro "Ano" da tela de projetos é atendido por `projetos_created_at_idx`
-- com um range (created_at >= '2026-01-01' and created_at < '2027-01-01').
-- Não há índice sobre extract(year from created_at): a extração de campo de um
-- timestamptz depende do TimeZone da sessão, portanto é STABLE — e o Postgres
-- só aceita expressões IMMUTABLE em índices.

-- Só projetos georreferenciados entram no mapa.
create index if not exists projetos_geo_idx on public.projetos (latitude, longitude)
  where ativo and latitude is not null and longitude is not null;

-- Busca textual tolerante a acento por nome + código.
create index if not exists projetos_busca_idx on public.projetos
  using gin (public.normalize_text(nome || ' ' || codigo) extensions.gin_trgm_ops);

drop trigger if exists projetos_set_updated_at on public.projetos;
create trigger projetos_set_updated_at
  before update on public.projetos
  for each row execute function public.tg_set_updated_at();

comment on table public.projetos is
  'Entidade agregadora. Colunas de progresso/valores são projeções da submissão mais recente de cada fase.';
comment on column public.projetos.codigo is 'Protocolo público do projeto, ex.: SMGO-00042.';

-- -----------------------------------------------------------------------------
-- Timeline / eventos do projeto
-- -----------------------------------------------------------------------------
create table if not exists public.projeto_eventos (
  id          uuid primary key default gen_random_uuid(),
  projeto_id  uuid not null references public.projetos (id) on delete cascade,
  tipo        text not null,
  titulo      text not null,
  descricao   text,
  usuario_id  uuid references public.profiles (id) on delete set null,
  metadata    jsonb not null default '{}'::jsonb,
  ocorrido_em timestamptz not null default now(),

  constraint projeto_eventos_metadata_obj check (jsonb_typeof(metadata) = 'object')
);

create index if not exists projeto_eventos_projeto_idx on public.projeto_eventos (projeto_id, ocorrido_em desc);

comment on table public.projeto_eventos is 'Linha do tempo exibida na página do projeto.';

-- -----------------------------------------------------------------------------
-- Comentários (com thread de 1 nível)
-- -----------------------------------------------------------------------------
create table if not exists public.comentarios (
  id         uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos    (id) on delete cascade,
  usuario_id uuid not null references public.profiles    (id) on delete cascade,
  parent_id  uuid references public.comentarios (id) on delete cascade,
  texto      text not null,
  editado    boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint comentarios_texto_nao_vazio check (char_length(btrim(texto)) > 0)
);

create index if not exists comentarios_projeto_idx on public.comentarios (projeto_id, created_at desc)
  where deleted_at is null;
create index if not exists comentarios_parent_idx  on public.comentarios (parent_id);

drop trigger if exists comentarios_set_updated_at on public.comentarios;
create trigger comentarios_set_updated_at
  before update on public.comentarios
  for each row execute function public.tg_set_updated_at();
