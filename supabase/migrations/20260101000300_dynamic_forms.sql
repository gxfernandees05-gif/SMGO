-- =============================================================================
-- SMGO :: 03 :: Motor de formulários dinâmicos
--
-- Modelo de versionamento:
--   forms            -> identidade estável do formulário (slug nunca muda)
--   form_versions    -> uma linha por versão; 'publicada' é IMUTÁVEL
--   form_sections    -> seções da versão
--   form_fields      -> campos da seção
--   form_field_options -> opções de select/radio/checkbox
--
-- Respostas apontam para form_version_id, nunca para form_id. Publicar a v2
-- jamais altera as respostas da v1 — elas continuam legíveis pelo schema
-- congelado em form_versions.schema_snapshot.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- forms
-- -----------------------------------------------------------------------------
create table if not exists public.forms (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  nome        text not null,
  descricao   text,
  icone       text,
  fase_alvo   public.projeto_fase,
  ordem       int  not null default 0,
  ativo       boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint forms_slug_unico unique (slug),
  constraint forms_slug_fmt   check (slug ~ '^[a-z0-9-]+$')
);

comment on table public.forms is 'Identidade estável de um formulário; o conteúdo vive nas versões.';
comment on column public.forms.fase_alvo is
  'Fase do projeto que este formulário alimenta (planejamento/licitacao/execucao).';

drop trigger if exists forms_set_updated_at on public.forms;
create trigger forms_set_updated_at
  before update on public.forms
  for each row execute function public.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- form_versions
-- -----------------------------------------------------------------------------
create table if not exists public.form_versions (
  id              uuid primary key default gen_random_uuid(),
  form_id         uuid not null references public.forms (id) on delete cascade,
  versao          int  not null,
  status          public.form_version_status not null default 'rascunho',
  changelog       text,
  -- Cópia congelada de seções+campos+opções no momento da publicação.
  -- Permite renderizar/ler respostas antigas sem depender das tabelas vivas.
  schema_snapshot jsonb,
  publicada_em    timestamptz,
  publicada_por   uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  created_by      uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now(),

  constraint form_versions_unica     unique (form_id, versao),
  constraint form_versions_versao_pos check (versao > 0),
  -- Uma versão publicada precisa ter data e snapshot.
  constraint form_versions_publicada_completa check (
    status <> 'publicada'
    or (publicada_em is not null and schema_snapshot is not null)
  )
);

create index if not exists form_versions_form_idx   on public.form_versions (form_id, versao desc);
create index if not exists form_versions_status_idx on public.form_versions (status);

-- No máximo UMA versão publicada por formulário (a vigente).
create unique index if not exists form_versions_uma_publicada
  on public.form_versions (form_id)
  where status = 'publicada';

-- No máximo UM rascunho aberto por formulário.
create unique index if not exists form_versions_um_rascunho
  on public.form_versions (form_id)
  where status = 'rascunho';

drop trigger if exists form_versions_set_updated_at on public.form_versions;
create trigger form_versions_set_updated_at
  before update on public.form_versions
  for each row execute function public.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- form_sections
-- -----------------------------------------------------------------------------
create table if not exists public.form_sections (
  id              uuid primary key default gen_random_uuid(),
  form_version_id uuid not null references public.form_versions (id) on delete cascade,
  ordem           int  not null,
  titulo          text not null,
  descricao       text,
  created_at      timestamptz not null default now(),

  constraint form_sections_ordem_unica unique (form_version_id, ordem) deferrable initially deferred,
  -- Alvo da FK composta de form_fields (garante seção e campo na mesma versão).
  constraint form_sections_id_versao unique (id, form_version_id)
);

create index if not exists form_sections_versao_idx on public.form_sections (form_version_id, ordem);

-- -----------------------------------------------------------------------------
-- form_fields
-- -----------------------------------------------------------------------------
create table if not exists public.form_fields (
  id               uuid primary key default gen_random_uuid(),
  form_section_id  uuid not null references public.form_sections (id) on delete cascade,
  -- Desnormalizado a partir da seção: `chave` precisa ser única na VERSÃO
  -- inteira (submissions.dados é um objeto plano), e índices de expressão
  -- no Postgres não podem conter subqueries. A FK composta abaixo impede
  -- que este valor divirja do form_version_id da seção.
  form_version_id  uuid not null,
  ordem            int  not null,
  -- Chave estável usada como propriedade em submissions.dados
  chave            text not null,
  label            text not null,
  tipo             public.field_type not null,
  obrigatorio      boolean not null default false,
  placeholder      text,
  ajuda            text,
  -- Restrições declarativas: {"min":0,"max":100,"maxLength":500,"step":0.01,"accept":["pdf"]}
  config           jsonb not null default '{}'::jsonb,
  -- Exibição condicional: {"campo":"tem_entrave","operador":"igual","valor":"sim"}
  condicional      jsonb,
  -- Espelha o campo para uma coluna de `projetos` (ex.: 'percentual_fisico').
  mapeia_projeto   text,
  largura          text not null default 'full',
  created_at       timestamptz not null default now(),

  constraint form_fields_ordem_unica  unique (form_section_id, ordem) deferrable initially deferred,
  constraint form_fields_chave_fmt    check (chave ~ '^[a-z][a-z0-9_]*$'),
  constraint form_fields_largura_ok   check (largura in ('full', 'half', 'third')),
  constraint form_fields_config_obj   check (jsonb_typeof(config) = 'object'),

  -- Whitelist explícita: `mapeia_projeto` é definido pelo admin e alimenta o
  -- trigger de promoção para public.projetos. Restringir aqui evita que um
  -- nome arbitrário de coluna chegue àquele código.
  constraint form_fields_mapeia_projeto_ok check (
    mapeia_projeto is null or mapeia_projeto in (
      'nome', 'objetivo', 'endereco', 'area_tematica', 'estruturante',
      'prioridade', 'risco', 'situacao_cronograma',
      'percentual_desenvolvimento', 'percentual_fisico', 'percentual_financeiro',
      'valor_estimado', 'valor_orcado', 'valor_contratado', 'valor_executado',
      'valor_aditivos', 'data_inicio', 'data_prevista_conclusao', 'dias_atraso',
      'coordenadas'
    )
  ),

  -- Amarra o campo à mesma versão da sua seção.
  constraint form_fields_secao_mesma_versao
    foreign key (form_section_id, form_version_id)
    references public.form_sections (id, form_version_id)
    on delete cascade,

  -- A chave identifica o campo dentro de toda a versão do formulário.
  constraint form_fields_chave_unica_por_versao unique (form_version_id, chave)
);

create index if not exists form_fields_secao_idx  on public.form_fields (form_section_id, ordem);
create index if not exists form_fields_versao_idx on public.form_fields (form_version_id);

comment on column public.form_fields.chave is
  'Identificador estável do campo dentro do formulário. Snake case.';
comment on column public.form_fields.mapeia_projeto is
  'Se preenchido, o valor deste campo é promovido para a coluna homônima em public.projetos.';

-- -----------------------------------------------------------------------------
-- form_field_options
-- -----------------------------------------------------------------------------
create table if not exists public.form_field_options (
  id                 uuid primary key default gen_random_uuid(),
  form_field_id      uuid not null references public.form_fields (id) on delete cascade,
  ordem              int  not null,
  valor              text not null,
  rotulo             text not null,
  -- Modela as opções "Outro: ______" dos formulários oficiais.
  permite_texto_livre boolean not null default false,

  constraint form_field_options_valor_unico unique (form_field_id, valor),
  constraint form_field_options_ordem_unica unique (form_field_id, ordem) deferrable initially deferred
);

create index if not exists form_field_options_campo_idx on public.form_field_options (form_field_id, ordem);

comment on column public.form_field_options.permite_texto_livre is
  'Quando true, marcar a opção habilita um input de texto complementar (ex.: "Outro: ___").';
