-- =============================================================================
-- SMGO :: BUNDLE COMPLETO
--
-- GERADO AUTOMATICAMENTE por scripts/dev/gerar-bundle.mjs — não edite.
--
-- Contém, NESTA ORDEM: as 21 migrations e depois o seed.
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



-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000000_extensions_and_enums.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 00 :: Extensões e tipos enumerados
-- Secretaria Municipal de Grandes Obras
-- =============================================================================

create extension if not exists "pgcrypto"  with schema extensions;
create extension if not exists "pg_trgm"   with schema extensions;
create extension if not exists "unaccent"  with schema extensions;
create extension if not exists "btree_gin" with schema extensions;

-- -----------------------------------------------------------------------------
-- Identidade e acesso
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('admin', 'usuario');
exception
  when duplicate_object then null;  -- ja existe
end $$;
do $$ begin
  create type public.user_status as enum ('ativo', 'bloqueado', 'pendente');
exception
  when duplicate_object then null;  -- ja existe
end $$;
-- -----------------------------------------------------------------------------
-- Formulários dinâmicos
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.form_version_status as enum ('rascunho', 'publicada', 'arquivada');
exception
  when duplicate_object then null;  -- ja existe
end $$;
-- Tipos de campo suportados pelo motor de formulários dinâmicos.
-- Cada valor tem um renderer no front-end e uma coluna de projeção em
-- submission_answers (ver migration 05).
do $$ begin
  create type public.field_type as enum (
  'texto',
  'texto_longo',
  'inteiro',
  'decimal',
  'moeda',
  'percentual',
  'data',
  'email',
  'telefone',
  'cnpj',
  'url',
  'select',
  'radio',
  'checkbox',
  'booleano',
  'coordenadas',
  'arquivo'
);
exception
  when duplicate_object then null;  -- ja existe
end $$;
-- -----------------------------------------------------------------------------
-- Ciclo de vida das respostas
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.submission_status as enum (
  'rascunho',
  'enviado',
  'em_analise',
  'aprovado',
  'devolvido'
);
exception
  when duplicate_object then null;  -- ja existe
end $$;
-- -----------------------------------------------------------------------------
-- Domínio de projetos / obras
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.projeto_fase as enum (
  'planejamento',
  'licitacao',
  'execucao',
  'concluido',
  'paralisado',
  'cancelado'
);
exception
  when duplicate_object then null;  -- ja existe
end $$;
do $$ begin
  create type public.prioridade as enum ('muito_alta', 'alta', 'media', 'baixa');
exception
  when duplicate_object then null;  -- ja existe
end $$;
do $$ begin
  create type public.nivel_risco as enum ('nenhum', 'baixo', 'medio', 'alto');
exception
  when duplicate_object then null;  -- ja existe
end $$;
do $$ begin
  create type public.situacao_cronograma as enum (
  'adiantado',
  'no_prazo',
  'pequeno_atraso',
  'atraso_significativo'
);
exception
  when duplicate_object then null;  -- ja existe
end $$;
-- -----------------------------------------------------------------------------
-- Rastreabilidade
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.historico_acao as enum ('insert', 'update', 'delete');
exception
  when duplicate_object then null;  -- ja existe
end $$;
do $$ begin
  create type public.audit_action as enum (
  'login',
  'logout',
  'criacao',
  'alteracao',
  'exclusao',
  'download',
  'exportacao',
  'upload',
  'publicacao'
);
exception
  when duplicate_object then null;  -- ja existe
end $$;
do $$ begin
  create type public.notificacao_tipo as enum (
  'formulario_enviado',
  'projeto_atrasado',
  'projeto_sem_atualizacao',
  'nova_versao',
  'pendencia',
  'risco_alto',
  'geral'
);
exception
  when duplicate_object then null;  -- ja existe
end $$;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000050_utils.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 00.5 :: Funções utilitárias compartilhadas
-- =============================================================================

-- Mantém updated_at coerente sem depender da aplicação.
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Texto normalizado (sem acento, minúsculo) para busca e slugs.
-- IMMUTABLE para permitir uso em índices de expressão.
create or replace function public.slugify(input text)
returns text
language sql
immutable
strict
set search_path = extensions, public, pg_temp
as $$
  select trim(
    both '-' from regexp_replace(
      lower(unaccent(input)),
      '[^a-z0-9]+', '-', 'g'
    )
  );
$$;

-- Só remove acentos/caixa; usada nos índices GIN de busca textual.
create or replace function public.normalize_text(input text)
returns text
language sql
immutable
set search_path = extensions, public, pg_temp
as $$
  select lower(unaccent(coalesce(input, '')));
$$;

-- Valida CNPJ pelos dois dígitos verificadores (mod 11).
create or replace function public.is_valid_cnpj(doc text)
returns boolean
language plpgsql
immutable
as $$
declare
  d     text;
  nums  int[];
  w1    int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  w2    int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  soma  int;
  dv1   int;
  dv2   int;
  i     int;
begin
  if doc is null then
    return false;
  end if;

  d := regexp_replace(doc, '\D', '', 'g');

  if length(d) <> 14 then
    return false;
  end if;

  -- Rejeita sequências repetidas (00000000000000, 11111111111111, ...).
  if d ~ '^(\d)\1{13}$' then
    return false;
  end if;

  nums := array(select (regexp_split_to_table(d, ''))::int);

  soma := 0;
  for i in 1..12 loop
    soma := soma + nums[i] * w1[i];
  end loop;
  dv1 := 11 - (soma % 11);
  if dv1 >= 10 then dv1 := 0; end if;

  if dv1 <> nums[13] then
    return false;
  end if;

  soma := 0;
  for i in 1..13 loop
    soma := soma + nums[i] * w2[i];
  end loop;
  dv2 := 11 - (soma % 11);
  if dv2 >= 10 then dv2 := 0; end if;

  return dv2 = nums[14];
end;
$$;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000100_core_orgs.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 01 :: Entidades organizacionais
-- secretarias · departamentos · empresas · bairros
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Secretarias
-- -----------------------------------------------------------------------------
create table if not exists public.secretarias (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  sigla       text not null,
  slug        text generated always as (public.slugify(sigla)) stored,
  descricao   text,
  responsavel text,
  email       text,
  telefone    text,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint secretarias_nome_unico  unique (nome),
  constraint secretarias_sigla_unica unique (sigla),
  constraint secretarias_sigla_len   check (char_length(sigla) between 2 and 20),
  constraint secretarias_email_fmt   check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create index if not exists secretarias_ativo_idx on public.secretarias (ativo) where ativo;
create index if not exists secretarias_busca_idx on public.secretarias
  using gin (public.normalize_text(nome) extensions.gin_trgm_ops);

comment on table public.secretarias is 'Secretarias municipais que preenchem e respondem pelos formulários.';

-- -----------------------------------------------------------------------------
-- Departamentos (subdivisão de uma secretaria)
-- -----------------------------------------------------------------------------
create table if not exists public.departamentos (
  id            uuid primary key default gen_random_uuid(),
  secretaria_id uuid not null references public.secretarias (id) on delete restrict,
  nome          text not null,
  sigla         text,
  descricao     text,
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint departamentos_nome_unico_por_secretaria unique (secretaria_id, nome)
);

create index if not exists departamentos_secretaria_idx on public.departamentos (secretaria_id);
create index if not exists departamentos_ativo_idx      on public.departamentos (ativo) where ativo;

comment on table public.departamentos is 'Departamentos vinculados a uma secretaria.';

-- -----------------------------------------------------------------------------
-- Empresas (licitantes / executoras)
-- -----------------------------------------------------------------------------
create table if not exists public.empresas (
  id            uuid primary key default gen_random_uuid(),
  razao_social  text not null,
  nome_fantasia text,
  -- Armazenado somente com dígitos; a formatação é responsabilidade da UI.
  cnpj          text not null,
  email         text,
  telefone      text,
  endereco      text,
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint empresas_cnpj_unico  unique (cnpj),
  constraint empresas_cnpj_digitos check (cnpj ~ '^\d{14}$'),
  constraint empresas_cnpj_valido  check (public.is_valid_cnpj(cnpj)),
  constraint empresas_email_fmt    check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create index if not exists empresas_ativo_idx on public.empresas (ativo) where ativo;
create index if not exists empresas_busca_idx on public.empresas
  using gin (public.normalize_text(razao_social) extensions.gin_trgm_ops);

comment on table public.empresas is 'Empresas vencedoras de licitação e/ou executoras de obras.';
comment on column public.empresas.cnpj is 'Somente dígitos (14). Validado por dígito verificador.';

-- -----------------------------------------------------------------------------
-- Bairros (normaliza o filtro "Projetos por bairro")
-- -----------------------------------------------------------------------------
create table if not exists public.bairros (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  regiao     text,
  ativo      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint bairros_nome_unico unique (nome)
);

create index if not exists bairros_ativo_idx on public.bairros (ativo) where ativo;
create index if not exists bairros_busca_idx on public.bairros
  using gin (public.normalize_text(nome) extensions.gin_trgm_ops);

comment on table public.bairros is 'Bairros do município; normaliza agregações do dashboard.';

-- -----------------------------------------------------------------------------
-- updated_at
-- -----------------------------------------------------------------------------
drop trigger if exists secretarias_set_updated_at on public.secretarias;
create trigger secretarias_set_updated_at
  before update on public.secretarias
  for each row execute function public.tg_set_updated_at();

drop trigger if exists departamentos_set_updated_at on public.departamentos;
create trigger departamentos_set_updated_at
  before update on public.departamentos
  for each row execute function public.tg_set_updated_at();

drop trigger if exists empresas_set_updated_at on public.empresas;
create trigger empresas_set_updated_at
  before update on public.empresas
  for each row execute function public.tg_set_updated_at();

drop trigger if exists bairros_set_updated_at on public.bairros;
create trigger bairros_set_updated_at
  before update on public.bairros
  for each row execute function public.tg_set_updated_at();


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000200_profiles_and_permissions.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 02 :: Perfis, permissões e helpers de autorização
-- =============================================================================

-- -----------------------------------------------------------------------------
-- profiles :: extensão 1-1 de auth.users
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  email           text not null,
  nome_completo   text not null default '',
  cargo           text,
  telefone        text,
  role            public.user_role   not null default 'usuario',
  status          public.user_status not null default 'ativo',
  secretaria_id   uuid references public.secretarias  (id) on delete set null,
  departamento_id uuid references public.departamentos (id) on delete set null,
  avatar_url      text,
  ultimo_login_em timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint profiles_email_unico unique (email)
);

create index if not exists profiles_role_idx        on public.profiles (role);
create index if not exists profiles_status_idx      on public.profiles (status);
create index if not exists profiles_secretaria_idx  on public.profiles (secretaria_id);
create index if not exists profiles_busca_idx       on public.profiles
  using gin (public.normalize_text(nome_completo) extensions.gin_trgm_ops);

comment on table public.profiles is 'Dados de aplicação do usuário; espelha auth.users 1-1.';

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- Catálogo de permissões (granularidade acima do enum role)
-- -----------------------------------------------------------------------------
create table if not exists public.permissoes (
  id        uuid primary key default gen_random_uuid(),
  chave     text not null,
  modulo    text not null,
  descricao text not null,

  constraint permissoes_chave_unica unique (chave),
  -- Convenção: <modulo>.<acao>  ex.: usuarios.criar
  constraint permissoes_chave_fmt   check (chave ~ '^[a-z_]+\.[a-z_]+$')
);

comment on table public.permissoes is 'Catálogo de permissões nomeadas, no formato modulo.acao.';

-- Permissões concedidas por papel (padrão do sistema).
create table if not exists public.role_permissoes (
  role         public.user_role not null,
  permissao_id uuid not null references public.permissoes (id) on delete cascade,

  primary key (role, permissao_id)
);

-- Concessões/revogações pontuais que sobrepõem o padrão do papel.
create table if not exists public.usuario_permissoes (
  usuario_id   uuid not null references public.profiles   (id) on delete cascade,
  permissao_id uuid not null references public.permissoes (id) on delete cascade,
  concedida    boolean not null default true,
  concedida_em timestamptz not null default now(),
  concedida_por uuid references public.profiles (id) on delete set null,

  primary key (usuario_id, permissao_id)
);

comment on column public.usuario_permissoes.concedida is
  'true concede, false revoga explicitamente uma permissão herdada do papel.';

-- -----------------------------------------------------------------------------
-- Helpers de autorização
--
-- SECURITY DEFINER + search_path fixo: as policies de `profiles` consultam
-- `profiles`, o que causaria recursão infinita sob RLS. Rodar como owner
-- (que ignora RLS) quebra o ciclo.
-- -----------------------------------------------------------------------------
create or replace function public.current_role_smgo()
returns public.user_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.profiles
     where id = auth.uid()
       and role = 'admin'
       and status = 'ativo'
  );
$$;

create or replace function public.is_ativo()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and status = 'ativo'
  );
$$;

create or replace function public.current_secretaria()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select secretaria_id from public.profiles where id = auth.uid();
$$;

-- Resolve papel + override individual. Override vence sobre o padrão do papel.
create or replace function public.has_permission(chave_permissao text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with alvo as (
    select id from public.permissoes where chave = chave_permissao
  ),
  override as (
    select up.concedida
      from public.usuario_permissoes up
      join alvo on alvo.id = up.permissao_id
     where up.usuario_id = auth.uid()
  ),
  por_papel as (
    select true as concedida
      from public.role_permissoes rp
      join alvo on alvo.id = rp.permissao_id
      join public.profiles p on p.id = auth.uid()
     where rp.role = p.role
  )
  select coalesce(
    (select concedida from override),
    (select concedida from por_papel),
    false
  ) and public.is_ativo();
$$;

-- -----------------------------------------------------------------------------
-- Provisionamento automático do profile ao criar o usuário no auth
--
-- SEGURANÇA: o papel é SEMPRE 'usuario' aqui. raw_user_meta_data é controlado
-- pelo cliente no fluxo de signup — honrar um `role` vindo dali permitiria
-- auto-promoção a admin. A elevação é feita depois, explicitamente, pela rota
-- administrativa usando a service_role key.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, nome_completo, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nome_completo', ''),
    'usuario'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000300_dynamic_forms.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000400_projetos.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000500_submissions.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 05 :: Submissões (respostas dos formulários)
--
-- Estratégia de armazenamento:
--   submissions.dados     -> jsonb, fonte da verdade. Autosave de rascunho e
--                            round-trip de renderização são triviais.
--   submission_answers    -> projeção relacional tipada, mantida por trigger.
--                            É o que sustenta filtros, relatórios e agregações
--                            sem varrer jsonb.
--
-- A projeção é derivada — nunca escrita pela aplicação — então não há risco de
-- divergência entre as duas representações.
-- =============================================================================

create sequence if not exists public.protocolo_seq;

create table if not exists public.submissions (
  id              uuid primary key default gen_random_uuid(),
  protocolo       text not null default 'SMGO-' || to_char(now(), 'YYYY') || '-' ||
                                         lpad(nextval('public.protocolo_seq')::text, 6, '0'),

  form_id         uuid not null references public.forms         (id) on delete restrict,
  -- Aponta para a VERSÃO, não para o formulário: é isso que preserva as
  -- respostas antigas quando uma v2 é publicada.
  form_version_id uuid not null references public.form_versions (id) on delete restrict,
  projeto_id      uuid references public.projetos (id) on delete set null,

  status          public.submission_status not null default 'rascunho',
  dados           jsonb not null default '{}'::jsonb,

  -- Denormalizado no envio para filtrar sem join.
  secretaria_id   uuid references public.secretarias (id) on delete set null,
  empresa_id      uuid references public.empresas    (id) on delete set null,
  bairro_id       uuid references public.bairros     (id) on delete set null,

  percentual_preenchimento numeric(5, 2) not null default 0,

  observacoes_admin text,
  motivo_devolucao  text,

  created_by   uuid not null references public.profiles (id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  submitted_at timestamptz,

  constraint submissions_protocolo_unico unique (protocolo),
  constraint submissions_dados_obj       check (jsonb_typeof(dados) = 'object'),
  constraint submissions_pct_range       check (percentual_preenchimento between 0 and 100),

  -- Rascunho nunca tem data de envio; qualquer estado posterior sempre tem.
  constraint submissions_submitted_coerente check (
    (status = 'rascunho' and submitted_at is null) or
    (status <> 'rascunho' and submitted_at is not null)
  ),
  constraint submissions_devolucao_exige_motivo check (
    status <> 'devolvido' or motivo_devolucao is not null
  )
);

create index if not exists submissions_form_idx        on public.submissions (form_id, created_at desc);
create index if not exists submissions_versao_idx      on public.submissions (form_version_id);
create index if not exists submissions_projeto_idx     on public.submissions (projeto_id);
create index if not exists submissions_status_idx      on public.submissions (status);
create index if not exists submissions_autor_idx       on public.submissions (created_by, created_at desc);
create index if not exists submissions_secretaria_idx  on public.submissions (secretaria_id);
create index if not exists submissions_empresa_idx     on public.submissions (empresa_id);
create index if not exists submissions_submitted_idx   on public.submissions (submitted_at desc) where submitted_at is not null;

-- Consultas ad-hoc dentro do jsonb (relatórios personalizados).
create index if not exists submissions_dados_gin on public.submissions using gin (dados jsonb_path_ops);

-- Um usuário só pode ter UM rascunho aberto por versão de formulário.
create unique index if not exists submissions_um_rascunho_por_usuario_versao
  on public.submissions (created_by, form_version_id)
  where status = 'rascunho';

drop trigger if exists submissions_set_updated_at on public.submissions;
create trigger submissions_set_updated_at
  before update on public.submissions
  for each row execute function public.tg_set_updated_at();

comment on table public.submissions is 'Respostas de uma versão específica de formulário.';
comment on column public.submissions.dados is
  'Objeto plano { chave_do_campo: valor }. Fonte da verdade das respostas.';

-- -----------------------------------------------------------------------------
-- submission_answers :: projeção relacional tipada (derivada, via trigger)
-- -----------------------------------------------------------------------------
create table if not exists public.submission_answers (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  form_field_id uuid references public.form_fields (id) on delete set null,
  -- Mantida mesmo se o campo for removido numa versão futura.
  chave         text not null,
  tipo          public.field_type not null,

  valor_texto  text,
  valor_numero numeric(20, 6),
  valor_data   date,
  valor_bool   boolean,
  -- Usado por checkbox (multi-seleção) e coordenadas.
  valor_json   jsonb,

  constraint submission_answers_unica unique (submission_id, chave)
);

create index if not exists submission_answers_submission_idx on public.submission_answers (submission_id);
create index if not exists submission_answers_chave_idx      on public.submission_answers (chave);
create index if not exists submission_answers_campo_idx      on public.submission_answers (form_field_id);

-- Filtros de relatório do tipo "chave = valor" e "chave entre X e Y".
create index if not exists submission_answers_chave_texto_idx  on public.submission_answers (chave, valor_texto);
create index if not exists submission_answers_chave_numero_idx on public.submission_answers (chave, valor_numero);
create index if not exists submission_answers_chave_data_idx   on public.submission_answers (chave, valor_data);
create index if not exists submission_answers_json_gin         on public.submission_answers using gin (valor_json jsonb_path_ops);

comment on table public.submission_answers is
  'Projeção tipada de submissions.dados. DERIVADA — mantida por trigger, não escrever direto.';


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000600_arquivos_notificacoes.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 06 :: Arquivos, notificações e configurações
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Arquivos anexados (metadados; o binário vive no Supabase Storage)
-- -----------------------------------------------------------------------------
create table if not exists public.arquivos (
  id            uuid primary key default gen_random_uuid(),
  projeto_id    uuid references public.projetos    (id) on delete cascade,
  submission_id uuid references public.submissions (id) on delete cascade,
  form_field_id uuid references public.form_fields (id) on delete set null,

  nome          text not null,
  nome_original text not null,
  -- Caminho dentro do bucket `anexos`.
  storage_path  text not null,
  mime_type     text not null,
  tamanho_bytes bigint not null,
  -- Versão do anexo para a mesma finalidade (mesmo campo/projeto).
  versao        int not null default 1,
  checksum      text,

  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz,

  constraint arquivos_storage_path_unico unique (storage_path),
  constraint arquivos_tamanho_positivo   check (tamanho_bytes > 0),
  -- Teto de 25 MB por arquivo, coerente com a policy do bucket.
  constraint arquivos_tamanho_maximo     check (tamanho_bytes <= 26214400),
  constraint arquivos_versao_positiva    check (versao > 0),

  -- Precisa pertencer a algo.
  constraint arquivos_tem_dono check (projeto_id is not null or submission_id is not null),

  -- Formatos permitidos: PDF, DOCX, XLSX, PNG, JPG, ZIP.
  constraint arquivos_mime_permitido check (
    mime_type in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/msword',
      'application/vnd.ms-excel',
      'image/png',
      'image/jpeg',
      'application/zip',
      'application/x-zip-compressed'
    )
  )
);

create index if not exists arquivos_projeto_idx    on public.arquivos (projeto_id, created_at desc) where deleted_at is null;
create index if not exists arquivos_submission_idx on public.arquivos (submission_id)               where deleted_at is null;
create index if not exists arquivos_uploader_idx   on public.arquivos (uploaded_by);
create index if not exists arquivos_imagens_idx    on public.arquivos (projeto_id)
  where deleted_at is null and mime_type in ('image/png', 'image/jpeg');

comment on table public.arquivos is 'Metadados dos anexos; soft delete preserva a trilha de auditoria.';

-- -----------------------------------------------------------------------------
-- Notificações internas
-- -----------------------------------------------------------------------------
create table if not exists public.notificacoes (
  id          uuid primary key default gen_random_uuid(),
  -- NULL = broadcast para todos os administradores.
  usuario_id  uuid references public.profiles (id) on delete cascade,
  tipo        public.notificacao_tipo not null,
  titulo      text not null,
  mensagem    text not null,
  link        text,
  entidade    text,
  entidade_id uuid,
  lida        boolean not null default false,
  lida_em     timestamptz,
  created_at  timestamptz not null default now(),

  constraint notificacoes_lida_coerente check (
    (lida and lida_em is not null) or (not lida and lida_em is null)
  )
);

-- Consulta quente: "minhas notificações não lidas, mais recentes primeiro".
create index if not exists notificacoes_usuario_idx on public.notificacoes (usuario_id, created_at desc);
create index if not exists notificacoes_nao_lidas_idx on public.notificacoes (usuario_id)
  where not lida;
create index if not exists notificacoes_broadcast_idx on public.notificacoes (created_at desc)
  where usuario_id is null;

comment on column public.notificacoes.usuario_id is
  'NULL indica notificação de broadcast, visível a todos os administradores.';

-- -----------------------------------------------------------------------------
-- Configurações do sistema (chave-valor tipado)
-- -----------------------------------------------------------------------------
create table if not exists public.configuracoes (
  chave      text primary key,
  valor      jsonb not null,
  descricao  text,
  categoria  text not null default 'geral',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),

  constraint configuracoes_chave_fmt check (chave ~ '^[a-z][a-z0-9_.]*$')
);

drop trigger if exists configuracoes_set_updated_at on public.configuracoes;
create trigger configuracoes_set_updated_at
  before update on public.configuracoes
  for each row execute function public.tg_set_updated_at();

comment on table public.configuracoes is 'Parâmetros operacionais editáveis pelo administrador.';


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000700_historico_auditoria.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 07 :: Histórico e auditoria
--
-- Ambas as tabelas são APPEND-ONLY. Não há policy de UPDATE/DELETE para
-- ninguém (nem admin) — a única forma de remover linhas é via service_role,
-- fora da aplicação. Ver migration 11 (RLS) e o REVOKE ao final deste arquivo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- historico :: diff campo a campo, uma linha por coluna alterada
-- -----------------------------------------------------------------------------
create table if not exists public.historico (
  id           bigint generated always as identity primary key,
  tabela       text not null,
  registro_id  uuid not null,
  acao         public.historico_acao not null,
  campo        text,
  valor_antigo text,
  valor_novo   text,
  usuario_id   uuid references public.profiles (id) on delete set null,
  ip           inet,
  user_agent   text,
  created_at   timestamptz not null default now()
);

-- Consulta quente: "histórico deste registro, mais recente primeiro".
create index if not exists historico_registro_idx on public.historico (tabela, registro_id, created_at desc);
create index if not exists historico_usuario_idx  on public.historico (usuario_id, created_at desc);
create index if not exists historico_created_idx  on public.historico (created_at desc);

comment on table public.historico is
  'Trilha imutável de alterações. Uma linha por campo alterado (acao=update).';

-- -----------------------------------------------------------------------------
-- auditoria :: eventos de negócio (login, export, download, ...)
-- -----------------------------------------------------------------------------
create table if not exists public.auditoria (
  id          bigint generated always as identity primary key,
  usuario_id  uuid references public.profiles (id) on delete set null,
  -- Preservado mesmo se o profile for removido.
  usuario_email text,
  acao        public.audit_action not null,
  entidade    text,
  entidade_id uuid,
  descricao   text,
  ip          inet,
  user_agent  text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),

  constraint auditoria_metadata_obj check (jsonb_typeof(metadata) = 'object')
);

create index if not exists auditoria_usuario_idx  on public.auditoria (usuario_id, created_at desc);
create index if not exists auditoria_acao_idx     on public.auditoria (acao, created_at desc);
create index if not exists auditoria_entidade_idx on public.auditoria (entidade, entidade_id);
create index if not exists auditoria_created_idx  on public.auditoria (created_at desc);

comment on table public.auditoria is 'Trilha imutável de eventos de negócio e acesso.';

-- -----------------------------------------------------------------------------
-- Imutabilidade reforçada na camada de privilégios.
-- RLS já bloqueia via ausência de policy, mas isto protege também contra
-- chamadas com BYPASSRLS que não sejam o owner.
-- -----------------------------------------------------------------------------
revoke update, delete, truncate on public.historico from authenticated, anon;
revoke update, delete, truncate on public.auditoria from authenticated, anon;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000800_functions_triggers.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 08 :: Funções de domínio e triggers
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Contexto da requisição (PostgREST expõe os headers via GUC)
-- -----------------------------------------------------------------------------
create or replace function public.request_ip()
returns inet
language plpgsql
stable
as $$
declare
  bruto text;
begin
  bruto := coalesce(
    current_setting('request.headers', true)::json ->> 'x-forwarded-for',
    current_setting('request.headers', true)::json ->> 'x-real-ip'
  );

  if bruto is null or bruto = '' then
    return null;
  end if;

  -- x-forwarded-for pode ser "cliente, proxy1, proxy2": o cliente é o primeiro.
  bruto := btrim(split_part(bruto, ',', 1));

  return bruto::inet;
exception
  when others then
    return null;  -- header ausente ou malformado nunca deve derrubar a escrita
end;
$$;

create or replace function public.request_user_agent()
returns text
language plpgsql
stable
as $$
begin
  return current_setting('request.headers', true)::json ->> 'user-agent';
exception
  when others then
    return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Casts tolerantes: `dados` vem de JSON e pode conter lixo do cliente.
-- Um valor inválido vira NULL na projeção em vez de abortar a submissão.
-- -----------------------------------------------------------------------------
create or replace function public.try_numeric(v text)
returns numeric
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  return v::numeric;
exception when others then
  return null;
end;
$$;

create or replace function public.try_date(v text)
returns date
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  return v::date;
exception when others then
  return null;
end;
$$;

create or replace function public.try_bool(v text)
returns boolean
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  return lower(v) in ('true', 't', 'sim', '1', 'yes');
end;
$$;

-- =============================================================================
-- HISTÓRICO :: trigger genérico, uma linha por campo alterado
-- =============================================================================
create or replace function public.tg_historico()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  dados_antigos jsonb := '{}'::jsonb;
  dados_novos   jsonb := '{}'::jsonb;
  chave         text;
  antigo        text;
  novo          text;
  ignorados     text[] := array['updated_at', 'created_at', 'ultima_atualizacao'];
  ator          uuid   := auth.uid();
  ip_req        inet   := public.request_ip();
  ua_req        text   := public.request_user_agent();
  alvo_id       uuid;
begin
  if tg_op = 'DELETE' then
    dados_antigos := to_jsonb(old);
    alvo_id := (dados_antigos ->> 'id')::uuid;

    insert into public.historico (tabela, registro_id, acao, usuario_id, ip, user_agent, valor_antigo)
    values (tg_table_name, alvo_id, 'delete', ator, ip_req, ua_req, dados_antigos::text);

    return old;
  end if;

  dados_novos := to_jsonb(new);
  alvo_id := (dados_novos ->> 'id')::uuid;

  if tg_op = 'INSERT' then
    insert into public.historico (tabela, registro_id, acao, usuario_id, ip, user_agent, valor_novo)
    values (tg_table_name, alvo_id, 'insert', ator, ip_req, ua_req, dados_novos::text);

    return new;
  end if;

  -- UPDATE: emite uma linha por coluna que de fato mudou.
  dados_antigos := to_jsonb(old);

  for chave in select jsonb_object_keys(dados_novos) loop
    continue when chave = any (ignorados);

    antigo := dados_antigos ->> chave;
    novo   := dados_novos   ->> chave;

    -- `is distinct from` trata NULL corretamente (NULL <> 'x' seria NULL).
    if antigo is distinct from novo then
      insert into public.historico
        (tabela, registro_id, acao, campo, valor_antigo, valor_novo, usuario_id, ip, user_agent)
      values
        (tg_table_name, alvo_id, 'update', chave, antigo, novo, ator, ip_req, ua_req);
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists projetos_historico on public.projetos;
create trigger projetos_historico
  after insert or update or delete on public.projetos
  for each row execute function public.tg_historico();

drop trigger if exists submissions_historico on public.submissions;
create trigger submissions_historico
  after insert or update or delete on public.submissions
  for each row execute function public.tg_historico();

drop trigger if exists profiles_historico on public.profiles;
create trigger profiles_historico
  after insert or update or delete on public.profiles
  for each row execute function public.tg_historico();

drop trigger if exists secretarias_historico on public.secretarias;
create trigger secretarias_historico
  after insert or update or delete on public.secretarias
  for each row execute function public.tg_historico();

drop trigger if exists empresas_historico on public.empresas;
create trigger empresas_historico
  after insert or update or delete on public.empresas
  for each row execute function public.tg_historico();

drop trigger if exists departamentos_historico on public.departamentos;
create trigger departamentos_historico
  after insert or update or delete on public.departamentos
  for each row execute function public.tg_historico();

drop trigger if exists form_versions_historico on public.form_versions;
create trigger form_versions_historico
  after insert or update or delete on public.form_versions
  for each row execute function public.tg_historico();

-- =============================================================================
-- IMUTABILIDADE :: uma versão publicada não pode ser alterada
-- =============================================================================
create or replace function public.tg_form_version_imutavel()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'publicada' then
    -- Arquivar é a única transição permitida a partir de 'publicada'.
    if new.status = 'arquivada' then
      return new;
    end if;

    raise exception
      'Versão % do formulário está publicada e é imutável. Crie uma nova versão.',
      old.versao
      using errcode = 'check_violation';
  end if;

  if old.status = 'arquivada' and new.status <> 'arquivada' then
    raise exception 'Versão arquivada não pode ser reaberta.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists form_versions_imutavel on public.form_versions;
create trigger form_versions_imutavel
  before update on public.form_versions
  for each row execute function public.tg_form_version_imutavel();

-- Seções, campos e opções de uma versão publicada também são congelados.
-- Nota de implementação: nada aqui pode usar uma única expressão CASE sobre
-- tg_table_name. O plpgsql prepara TODOS os ramos da expressão, então uma
-- referência a `new.form_field_id` quebraria o trigger em form_sections, que
-- não tem essa coluna. Pelo mesmo motivo, `NEW` não existe em DELETE e `OLD`
-- não existe em INSERT: os ramos abaixo são separados por TG_OP.
create or replace function public.tg_estrutura_versao_imutavel()
returns trigger
language plpgsql
as $$
declare
  versao_id     uuid;
  campo_id      uuid;
  versao_status public.form_version_status;
begin
  if tg_table_name = 'form_field_options' then
    if tg_op = 'DELETE' then
      campo_id := old.form_field_id;
    else
      campo_id := new.form_field_id;
    end if;

    select ff.form_version_id into versao_id
      from public.form_fields ff
     where ff.id = campo_id;
  else
    -- form_sections e form_fields carregam form_version_id diretamente.
    if tg_op = 'DELETE' then
      versao_id := old.form_version_id;
    else
      versao_id := new.form_version_id;
    end if;
  end if;

  select fv.status into versao_status
    from public.form_versions fv
   where fv.id = versao_id;

  -- Versão (ou campo pai) já removida em cascade: nada a proteger.
  if versao_status is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if versao_status <> 'rascunho' then
    raise exception 'A estrutura de uma versão % não pode ser alterada.', versao_status
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists form_sections_imutavel on public.form_sections;
create trigger form_sections_imutavel
  before insert or update or delete on public.form_sections
  for each row execute function public.tg_estrutura_versao_imutavel();

drop trigger if exists form_fields_imutavel on public.form_fields;
create trigger form_fields_imutavel
  before insert or update or delete on public.form_fields
  for each row execute function public.tg_estrutura_versao_imutavel();

drop trigger if exists form_field_options_imutavel on public.form_field_options;
create trigger form_field_options_imutavel
  before insert or update or delete on public.form_field_options
  for each row execute function public.tg_estrutura_versao_imutavel();

-- =============================================================================
-- PUBLICAÇÃO :: congela o snapshot e abre a próxima versão
-- =============================================================================
create or replace function public.montar_schema_snapshot(p_form_version_id uuid)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    jsonb_build_object(
      'form_version_id', p_form_version_id,
      'secoes', coalesce(
        (
          -- Ordenação numérica: `order by secao ->> 'ordem'` compararia texto,
          -- colocando a seção 10 antes da 2.
          select jsonb_agg(secao order by (secao ->> 'ordem')::int)
          from (
            select jsonb_build_object(
              'id',        fs.id,
              'ordem',     fs.ordem,
              'titulo',    fs.titulo,
              'descricao', fs.descricao,
              'campos', coalesce(
                (
                  select jsonb_agg(
                    jsonb_build_object(
                      'id',             ff.id,
                      'ordem',          ff.ordem,
                      'chave',          ff.chave,
                      'label',          ff.label,
                      'tipo',           ff.tipo,
                      'obrigatorio',    ff.obrigatorio,
                      'placeholder',    ff.placeholder,
                      'ajuda',          ff.ajuda,
                      'config',         ff.config,
                      'condicional',    ff.condicional,
                      'mapeia_projeto', ff.mapeia_projeto,
                      'largura',        ff.largura,
                      'opcoes', coalesce(
                        (
                          select jsonb_agg(
                            jsonb_build_object(
                              'valor',               fo.valor,
                              'rotulo',              fo.rotulo,
                              'permite_texto_livre', fo.permite_texto_livre
                            ) order by fo.ordem
                          )
                          from public.form_field_options fo
                          where fo.form_field_id = ff.id
                        ),
                        '[]'::jsonb
                      )
                    ) order by ff.ordem
                  )
                  from public.form_fields ff
                  where ff.form_section_id = fs.id
                ),
                '[]'::jsonb
              )
            ) as secao
            from public.form_sections fs
            where fs.form_version_id = p_form_version_id
          ) s
        ),
        '[]'::jsonb
      )
    ),
    '{}'::jsonb
  );
$$;

-- Publica o rascunho vigente e devolve o id da nova versão de rascunho criada.
-- Toda a estrutura é clonada para a nova versão, de modo que o admin continue
-- editando sem tocar no que já foi publicado.
create or replace function public.publicar_versao_formulario(
  p_form_version_id uuid,
  p_changelog       text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_form_id      uuid;
  v_versao       int;
  v_status       public.form_version_status;
  v_nova_versao  uuid;
  v_proximo_num  int;
  mapa_secoes    jsonb := '{}'::jsonb;
  mapa_campos    jsonb := '{}'::jsonb;
  r_secao        record;
  r_campo        record;
  nova_secao_id  uuid;
  novo_campo_id  uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem publicar versões.'
      using errcode = 'insufficient_privilege';
  end if;

  select form_id, versao, status
    into v_form_id, v_versao, v_status
    from public.form_versions
   where id = p_form_version_id
   for update;

  if not found then
    raise exception 'Versão % não encontrada.', p_form_version_id
      using errcode = 'no_data_found';
  end if;

  if v_status <> 'rascunho' then
    raise exception 'Só é possível publicar uma versão em rascunho (status atual: %).', v_status
      using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.form_sections where form_version_id = p_form_version_id) then
    raise exception 'Não é possível publicar uma versão sem seções.'
      using errcode = 'check_violation';
  end if;

  -- Arquiva a publicada anterior. O índice parcial `form_versions_uma_publicada`
  -- garante que exista no máximo uma; arquivar antes evita violá-lo.
  update public.form_versions
     set status = 'arquivada'
   where form_id = v_form_id
     and status = 'publicada';

  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         publicada_por   = auth.uid(),
         changelog       = coalesce(p_changelog, changelog),
         schema_snapshot = public.montar_schema_snapshot(p_form_version_id)
   where id = p_form_version_id;

  -- Abre o próximo rascunho clonando a estrutura recém-publicada.
  select coalesce(max(versao), 0) + 1 into v_proximo_num
    from public.form_versions where form_id = v_form_id;

  insert into public.form_versions (form_id, versao, status, created_by)
  values (v_form_id, v_proximo_num, 'rascunho', auth.uid())
  returning id into v_nova_versao;

  for r_secao in
    select * from public.form_sections
     where form_version_id = p_form_version_id order by ordem
  loop
    insert into public.form_sections (form_version_id, ordem, titulo, descricao)
    values (v_nova_versao, r_secao.ordem, r_secao.titulo, r_secao.descricao)
    returning id into nova_secao_id;

    mapa_secoes := mapa_secoes || jsonb_build_object(r_secao.id::text, nova_secao_id::text);
  end loop;

  for r_campo in
    select ff.* from public.form_fields ff
      join public.form_sections fs on fs.id = ff.form_section_id
     where fs.form_version_id = p_form_version_id
     order by fs.ordem, ff.ordem
  loop
    insert into public.form_fields (
      form_section_id, form_version_id, ordem, chave, label, tipo, obrigatorio,
      placeholder, ajuda, config, condicional, mapeia_projeto, largura
    )
    values (
      (mapa_secoes ->> r_campo.form_section_id::text)::uuid,
      v_nova_versao,
      r_campo.ordem, r_campo.chave, r_campo.label, r_campo.tipo, r_campo.obrigatorio,
      r_campo.placeholder, r_campo.ajuda, r_campo.config, r_campo.condicional,
      r_campo.mapeia_projeto, r_campo.largura
    )
    returning id into novo_campo_id;

    mapa_campos := mapa_campos || jsonb_build_object(r_campo.id::text, novo_campo_id::text);
  end loop;

  insert into public.form_field_options (form_field_id, ordem, valor, rotulo, permite_texto_livre)
  select
    (mapa_campos ->> fo.form_field_id::text)::uuid,
    fo.ordem, fo.valor, fo.rotulo, fo.permite_texto_livre
  from public.form_field_options fo
  join public.form_fields ff on ff.id = fo.form_field_id
  join public.form_sections fs on fs.id = ff.form_section_id
  where fs.form_version_id = p_form_version_id;

  -- Avisa os administradores de que há uma nova versão vigente.
  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
  select
    null,
    'nova_versao',
    'Nova versão publicada',
    format('O formulário "%s" passou a vigorar na versão %s.', f.nome, v_versao),
    'form_versions',
    p_form_version_id,
    '/admin/formularios/' || f.id
  from public.forms f where f.id = v_form_id;

  return v_nova_versao;
end;
$$;

comment on function public.publicar_versao_formulario is
  'Publica um rascunho (congelando schema_snapshot) e abre a próxima versão clonada.';


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000850_submission_triggers.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 08.5 :: Triggers de submissão
--   1. projeção de `dados` em submission_answers
--   2. cálculo do percentual de preenchimento
--   3. promoção dos valores para o projeto (no envio)
--   4. notificações
-- =============================================================================

-- Um valor conta como "preenchido"? String vazia e array vazio não contam.
create or replace function public.valor_preenchido(v jsonb)
returns boolean
language sql
immutable
as $$
  select case
    when v is null or jsonb_typeof(v) = 'null' then false
    when jsonb_typeof(v) = 'string' then btrim(v #>> '{}') <> ''
    when jsonb_typeof(v) = 'array'  then jsonb_array_length(v) > 0
    when jsonb_typeof(v) = 'object' then v <> '{}'::jsonb
    else true
  end;
$$;

-- -----------------------------------------------------------------------------
-- 1 + 2 :: projeção tipada e percentual de preenchimento
-- -----------------------------------------------------------------------------
create or replace function public.tg_sync_submission_answers()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  total_obrigatorios int;
  preenchidos        int;
  pct                numeric(5, 2);
begin
  -- Reprojeta do zero: mais simples e barato do que reconciliar diffs, e o
  -- volume de campos por submissão é pequeno (dezenas).
  delete from public.submission_answers where submission_id = new.id;

  insert into public.submission_answers (
    submission_id, form_field_id, chave, tipo,
    valor_texto, valor_numero, valor_data, valor_bool, valor_json
  )
  select
    new.id,
    ff.id,
    ff.chave,
    ff.tipo,
    case
      when ff.tipo in ('texto','texto_longo','email','telefone','cnpj','url','select','radio')
        then nullif(btrim(new.dados #>> array[ff.chave]), '')
      else null
    end,
    case
      when ff.tipo in ('inteiro','decimal','moeda','percentual')
        then public.try_numeric(new.dados #>> array[ff.chave])
      else null
    end,
    case
      when ff.tipo = 'data' then public.try_date(new.dados #>> array[ff.chave])
      else null
    end,
    case
      when ff.tipo = 'booleano' then public.try_bool(new.dados #>> array[ff.chave])
      else null
    end,
    case
      when ff.tipo in ('checkbox','coordenadas','arquivo') then new.dados -> ff.chave
      else null
    end
  from public.form_fields ff
  where ff.form_version_id = new.form_version_id
    and new.dados ? ff.chave
    and public.valor_preenchido(new.dados -> ff.chave);

  -- Percentual sobre os campos OBRIGATÓRIOS da versão; se não houver nenhum,
  -- mede sobre todos os campos.
  select
    count(*) filter (where ff.obrigatorio),
    count(*) filter (where ff.obrigatorio and public.valor_preenchido(new.dados -> ff.chave))
    into total_obrigatorios, preenchidos
  from public.form_fields ff
  where ff.form_version_id = new.form_version_id;

  if total_obrigatorios = 0 then
    select
      count(*),
      count(*) filter (where public.valor_preenchido(new.dados -> ff.chave))
      into total_obrigatorios, preenchidos
    from public.form_fields ff
    where ff.form_version_id = new.form_version_id;
  end if;

  pct := case
    when total_obrigatorios = 0 then 0
    else round((preenchidos::numeric / total_obrigatorios) * 100, 2)
  end;

  if new.percentual_preenchimento is distinct from pct then
    update public.submissions
       set percentual_preenchimento = pct
     where id = new.id;
  end if;

  return new;
end;
$$;

-- AFTER: `new.id` precisa existir para a FK de submission_answers.
drop trigger if exists submissions_sync_answers on public.submissions;
create trigger submissions_sync_answers
  after insert or update of dados on public.submissions
  for each row execute function public.tg_sync_submission_answers();

-- -----------------------------------------------------------------------------
-- 3 :: promoção dos valores da submissão para o projeto
--
-- Sem SQL dinâmico: as colunas alvo são um conjunto fechado (ver a constraint
-- form_fields_mapeia_projeto_ok). `patch` é um jsonb {coluna: valor} e o
-- UPDATE abaixo lê cada coluna explicitamente, preservando o valor atual
-- quando a chave não vier na submissão.
-- -----------------------------------------------------------------------------
create or replace function public.tg_promover_para_projeto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  patch        jsonb := '{}'::jsonb;
  r            record;
  bruto        jsonb;
  v_projeto_id uuid := new.projeto_id;
  v_fase       public.projeto_fase;
  v_nome       text;
begin
  -- Só promove quando a submissão está efetivamente enviada.
  if new.status = 'rascunho' then
    return new;
  end if;

  for r in
    select ff.chave, ff.mapeia_projeto, ff.tipo
      from public.form_fields ff
     where ff.form_version_id = new.form_version_id
       and ff.mapeia_projeto is not null
  loop
    bruto := new.dados -> r.chave;
    continue when not public.valor_preenchido(bruto);

    if r.mapeia_projeto = 'coordenadas' then
      -- {"lat": -22.9, "lng": -43.2}
      patch := patch
        || jsonb_build_object('latitude',  bruto -> 'lat')
        || jsonb_build_object('longitude', bruto -> 'lng');
    else
      patch := patch || jsonb_build_object(r.mapeia_projeto, bruto);
    end if;
  end loop;

  select f.fase_alvo into v_fase
    from public.forms f where f.id = new.form_id;

  v_nome := coalesce(nullif(btrim(patch ->> 'nome'), ''), 'Projeto ' || new.protocolo);

  -- Primeira submissão enviada cria o projeto.
  if v_projeto_id is null then
    insert into public.projetos (nome, secretaria_id, empresa_id, bairro_id, fase, created_by)
    values (v_nome, new.secretaria_id, new.empresa_id, new.bairro_id,
            coalesce(v_fase, 'planejamento'), new.created_by)
    returning id into v_projeto_id;

    update public.submissions set projeto_id = v_projeto_id where id = new.id;
  end if;

  update public.projetos p set
    nome     = coalesce(nullif(btrim(patch ->> 'nome'), ''), p.nome),
    objetivo = coalesce(patch ->> 'objetivo', p.objetivo),
    endereco = coalesce(patch ->> 'endereco', p.endereco),

    latitude  = coalesce(public.try_numeric(patch ->> 'latitude'),  p.latitude),
    longitude = coalesce(public.try_numeric(patch ->> 'longitude'), p.longitude),

    area_tematica = coalesce(patch ->> 'area_tematica', p.area_tematica),
    estruturante  = coalesce(public.try_bool(patch ->> 'estruturante'), p.estruturante),

    prioridade = coalesce(
      (select v::public.prioridade from (select patch ->> 'prioridade' as v) t
        where t.v = any (enum_range(null::public.prioridade)::text[])),
      p.prioridade
    ),
    risco = coalesce(
      (select v::public.nivel_risco from (select patch ->> 'risco' as v) t
        where t.v = any (enum_range(null::public.nivel_risco)::text[])),
      p.risco
    ),
    situacao_cronograma = coalesce(
      (select v::public.situacao_cronograma from (select patch ->> 'situacao_cronograma' as v) t
        where t.v = any (enum_range(null::public.situacao_cronograma)::text[])),
      p.situacao_cronograma
    ),

    percentual_desenvolvimento = coalesce(public.try_numeric(patch ->> 'percentual_desenvolvimento'), p.percentual_desenvolvimento),
    percentual_fisico          = coalesce(public.try_numeric(patch ->> 'percentual_fisico'),          p.percentual_fisico),
    percentual_financeiro      = coalesce(public.try_numeric(patch ->> 'percentual_financeiro'),      p.percentual_financeiro),

    valor_estimado   = coalesce(public.try_numeric(patch ->> 'valor_estimado'),   p.valor_estimado),
    valor_orcado     = coalesce(public.try_numeric(patch ->> 'valor_orcado'),     p.valor_orcado),
    valor_contratado = coalesce(public.try_numeric(patch ->> 'valor_contratado'), p.valor_contratado),
    valor_executado  = coalesce(public.try_numeric(patch ->> 'valor_executado'),  p.valor_executado),
    valor_aditivos   = coalesce(public.try_numeric(patch ->> 'valor_aditivos'),   p.valor_aditivos),

    data_inicio             = coalesce(public.try_date(patch ->> 'data_inicio'),             p.data_inicio),
    data_prevista_conclusao = coalesce(public.try_date(patch ->> 'data_prevista_conclusao'), p.data_prevista_conclusao),
    dias_atraso             = coalesce(public.try_numeric(patch ->> 'dias_atraso')::int,     p.dias_atraso),

    -- A fase avança conforme o formulário respondido, nunca retrocede
    -- para projetos já concluídos.
    fase = case
      when p.fase = 'concluido' then p.fase
      else coalesce(v_fase, p.fase)
    end,

    secretaria_id = coalesce(new.secretaria_id, p.secretaria_id),
    empresa_id    = coalesce(new.empresa_id,    p.empresa_id),
    bairro_id     = coalesce(new.bairro_id,     p.bairro_id),

    ultima_atualizacao = now()
  where p.id = v_projeto_id;

  -- Timeline
  insert into public.projeto_eventos (projeto_id, tipo, titulo, descricao, usuario_id, metadata)
  select
    v_projeto_id,
    'submissao',
    format('Formulário "%s" enviado', f.nome),
    'Protocolo ' || new.protocolo,
    new.created_by,
    jsonb_build_object('submission_id', new.id, 'protocolo', new.protocolo)
  from public.forms f where f.id = new.form_id;

  return new;
end;
$$;

drop trigger if exists submissions_promover_projeto on public.submissions;
create trigger submissions_promover_projeto
  after insert or update of status, dados on public.submissions
  for each row
  when (new.status <> 'rascunho')
  execute function public.tg_promover_para_projeto();

-- -----------------------------------------------------------------------------
-- 4 :: notificações
-- -----------------------------------------------------------------------------
create or replace function public.tg_notificar_submissao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Dispara só na transição rascunho -> enviado.
  if tg_op = 'UPDATE' and old.status = new.status then
    return new;
  end if;

  if new.status <> 'enviado' then
    return new;
  end if;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
  select
    null,  -- broadcast para administradores
    'formulario_enviado',
    'Novo formulário enviado',
    format('%s enviou "%s" (protocolo %s).',
           coalesce(nullif(pr.nome_completo, ''), pr.email), f.nome, new.protocolo),
    'submissions',
    new.id,
    '/admin/submissoes/' || new.id
  from public.forms f
  cross join public.profiles pr
  where f.id = new.form_id
    and pr.id = new.created_by;

  return new;
end;
$$;

drop trigger if exists submissions_notificar on public.submissions;
create trigger submissions_notificar
  after insert or update of status on public.submissions
  for each row execute function public.tg_notificar_submissao();

-- Risco alto detectado ao consolidar o projeto.
create or replace function public.tg_notificar_risco_alto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.risco = 'alto' and (tg_op = 'INSERT' or old.risco is distinct from 'alto') then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
    values (
      null,
      'risco_alto',
      'Projeto com risco alto',
      format('O projeto %s (%s) foi classificado como risco alto.', new.nome, new.codigo),
      'projetos',
      new.id,
      '/admin/projetos/' || new.id
    );
  end if;

  return new;
end;
$$;

drop trigger if exists projetos_notificar_risco on public.projetos;
create trigger projetos_notificar_risco
  after insert or update of risco on public.projetos
  for each row execute function public.tg_notificar_risco_alto();


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101000900_views_dashboard.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101001000_rls_policies.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 10 :: Row Level Security
--
-- Princípio: NEGAR por padrão. RLS habilitado em todas as tabelas de negócio.
-- O usuário comum enxerga apenas os formulários publicados e as próprias
-- submissões. Nada de projetos, histórico, auditoria ou cadastros.
-- =============================================================================

alter table public.secretarias        enable row level security;
alter table public.departamentos      enable row level security;
alter table public.empresas           enable row level security;
alter table public.bairros            enable row level security;
alter table public.profiles           enable row level security;
alter table public.permissoes         enable row level security;
alter table public.role_permissoes    enable row level security;
alter table public.usuario_permissoes enable row level security;
alter table public.forms              enable row level security;
alter table public.form_versions      enable row level security;
alter table public.form_sections      enable row level security;
alter table public.form_fields        enable row level security;
alter table public.form_field_options enable row level security;
alter table public.projetos           enable row level security;
alter table public.projeto_eventos    enable row level security;
alter table public.comentarios        enable row level security;
alter table public.submissions        enable row level security;
alter table public.submission_answers enable row level security;
alter table public.arquivos           enable row level security;
alter table public.notificacoes       enable row level security;
alter table public.configuracoes      enable row level security;
alter table public.historico          enable row level security;
alter table public.auditoria          enable row level security;

-- =============================================================================
-- profiles
-- =============================================================================
drop policy if exists profiles_select_proprio on public.profiles;
create policy profiles_select_proprio on public.profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_admin());

drop policy if exists profiles_update_proprio on public.profiles;
create policy profiles_update_proprio on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.is_ativo())
  with check (id = auth.uid());

drop policy if exists profiles_admin_tudo on public.profiles;
create policy profiles_admin_tudo on public.profiles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- RLS não compara OLD com NEW. Sem isto, `profiles_update_proprio` deixaria o
-- usuário se promover a admin ou se desbloquear editando o próprio registro.
create or replace function public.tg_protege_campos_sensiveis_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- auth.uid() nulo = não há usuário autenticado no contexto: é a service_role
  -- (rotas administrativas de criação/elevação de usuário), uma migration ou o
  -- seed. Esses caminhos já exigem a chave secreta do servidor. Sem esta saída,
  -- nem o próprio administrador conseguiria definir o papel de um usuário,
  -- porque a service_role não carrega JWT e is_admin() seria sempre falso.
  if auth.uid() is null then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'Alteração de papel não permitida.' using errcode = 'insufficient_privilege';
  end if;

  if new.status is distinct from old.status then
    raise exception 'Alteração de status não permitida.' using errcode = 'insufficient_privilege';
  end if;

  if new.secretaria_id is distinct from old.secretaria_id then
    raise exception 'Alteração de secretaria não permitida.' using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protege_campos_sensiveis on public.profiles;
create trigger profiles_protege_campos_sensiveis
  before update on public.profiles
  for each row execute function public.tg_protege_campos_sensiveis_profile();

-- =============================================================================
-- Cadastros de apoio :: leitura para todos autenticados, escrita só admin
-- =============================================================================
drop policy if exists secretarias_select on public.secretarias;
create policy secretarias_select on public.secretarias
  for select to authenticated using (public.is_ativo());
drop policy if exists secretarias_admin on public.secretarias;
create policy secretarias_admin on public.secretarias
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists departamentos_select on public.departamentos;
create policy departamentos_select on public.departamentos
  for select to authenticated using (public.is_ativo());
drop policy if exists departamentos_admin on public.departamentos;
create policy departamentos_admin on public.departamentos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists empresas_select on public.empresas;
create policy empresas_select on public.empresas
  for select to authenticated using (public.is_ativo());
drop policy if exists empresas_admin on public.empresas;
create policy empresas_admin on public.empresas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists bairros_select on public.bairros;
create policy bairros_select on public.bairros
  for select to authenticated using (public.is_ativo());
drop policy if exists bairros_admin on public.bairros;
create policy bairros_admin on public.bairros
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists configuracoes_select on public.configuracoes;
create policy configuracoes_select on public.configuracoes
  for select to authenticated using (public.is_ativo());
drop policy if exists configuracoes_admin on public.configuracoes;
create policy configuracoes_admin on public.configuracoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Permissões :: somente admin
-- =============================================================================
drop policy if exists permissoes_admin on public.permissoes;
create policy permissoes_admin on public.permissoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists role_permissoes_admin on public.role_permissoes;
create policy role_permissoes_admin on public.role_permissoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists usuario_permissoes_admin on public.usuario_permissoes;
create policy usuario_permissoes_admin on public.usuario_permissoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- O usuário precisa enxergar as próprias permissões para a UI se adaptar.
drop policy if exists usuario_permissoes_select_proprio on public.usuario_permissoes;
create policy usuario_permissoes_select_proprio on public.usuario_permissoes
  for select to authenticated using (usuario_id = auth.uid());

-- =============================================================================
-- Formulários :: usuário só vê a versão PUBLICADA
-- =============================================================================
drop policy if exists forms_select on public.forms;
create policy forms_select on public.forms
  for select to authenticated
  using (public.is_ativo() and (ativo or public.is_admin()));

drop policy if exists forms_admin on public.forms;
create policy forms_admin on public.forms
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists form_versions_select on public.form_versions;
create policy form_versions_select on public.form_versions
  for select to authenticated
  using (public.is_ativo() and (status = 'publicada' or public.is_admin()));

drop policy if exists form_versions_admin on public.form_versions;
create policy form_versions_admin on public.form_versions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Uma seção/campo/opção é visível se a sua versão for visível.
drop policy if exists form_sections_select on public.form_sections;
create policy form_sections_select on public.form_sections
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.form_versions fv
       where fv.id = form_version_id and fv.status = 'publicada'
    )
  );
drop policy if exists form_sections_admin on public.form_sections;
create policy form_sections_admin on public.form_sections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists form_fields_select on public.form_fields;
create policy form_fields_select on public.form_fields
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.form_versions fv
       where fv.id = form_version_id and fv.status = 'publicada'
    )
  );
drop policy if exists form_fields_admin on public.form_fields;
create policy form_fields_admin on public.form_fields
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists form_field_options_select on public.form_field_options;
create policy form_field_options_select on public.form_field_options
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1
        from public.form_fields ff
        join public.form_versions fv on fv.id = ff.form_version_id
       where ff.id = form_field_id and fv.status = 'publicada'
    )
  );
drop policy if exists form_field_options_admin on public.form_field_options;
create policy form_field_options_admin on public.form_field_options
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Submissões :: o usuário só toca nas próprias, e só edita rascunho
-- =============================================================================
drop policy if exists submissions_select_proprio on public.submissions;
create policy submissions_select_proprio on public.submissions
  for select to authenticated
  using (created_by = auth.uid() and public.is_ativo());

drop policy if exists submissions_select_admin on public.submissions;
create policy submissions_select_admin on public.submissions
  for select to authenticated using (public.is_admin());

drop policy if exists submissions_insert_proprio on public.submissions;
create policy submissions_insert_proprio on public.submissions
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_ativo()
    -- Só é possível responder a uma versão publicada.
    and exists (
      select 1 from public.form_versions fv
       where fv.id = form_version_id and fv.status = 'publicada'
    )
  );

-- USING filtra as linhas editáveis (só rascunho); WITH CHECK impede que a
-- linha resultante escape do escopo do usuário.
drop policy if exists submissions_update_rascunho on public.submissions;
create policy submissions_update_rascunho on public.submissions
  for update to authenticated
  using (created_by = auth.uid() and status = 'rascunho' and public.is_ativo())
  with check (created_by = auth.uid() and status in ('rascunho', 'enviado'));

drop policy if exists submissions_delete_rascunho on public.submissions;
create policy submissions_delete_rascunho on public.submissions
  for delete to authenticated
  using (created_by = auth.uid() and status = 'rascunho' and public.is_ativo());

drop policy if exists submissions_admin on public.submissions;
create policy submissions_admin on public.submissions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Projeção derivada: leitura acompanha a submissão; escrita só pelos triggers
-- (SECURITY DEFINER, que ignora RLS). Nenhuma policy de INSERT/UPDATE/DELETE.
drop policy if exists submission_answers_select on public.submission_answers;
create policy submission_answers_select on public.submission_answers
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.submissions s
       where s.id = submission_id and s.created_by = auth.uid()
    )
  );

-- =============================================================================
-- Projetos :: escrita exclusiva do administrador
-- =============================================================================
drop policy if exists projetos_admin on public.projetos;
create policy projetos_admin on public.projetos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Leitura restrita à própria secretaria. Necessária para que o usuário vincule
-- um formulário de Licitação/Execução a um projeto já existente — sem isso ele
-- não conseguiria selecioná-lo. É read-only e não expõe área administrativa.
drop policy if exists projetos_select_secretaria on public.projetos;
create policy projetos_select_secretaria on public.projetos
  for select to authenticated
  using (
    public.is_ativo()
    and ativo
    and secretaria_id is not null
    and secretaria_id = public.current_secretaria()
  );

drop policy if exists projeto_eventos_admin on public.projeto_eventos;
create policy projeto_eventos_admin on public.projeto_eventos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists comentarios_select_admin on public.comentarios;
create policy comentarios_select_admin on public.comentarios
  for select to authenticated using (public.is_admin());

drop policy if exists comentarios_insert_admin on public.comentarios;
create policy comentarios_insert_admin on public.comentarios
  for insert to authenticated with check (public.is_admin() and usuario_id = auth.uid());

drop policy if exists comentarios_update_proprio on public.comentarios;
create policy comentarios_update_proprio on public.comentarios
  for update to authenticated
  using (usuario_id = auth.uid() and public.is_admin())
  with check (usuario_id = auth.uid());

drop policy if exists comentarios_delete_admin on public.comentarios;
create policy comentarios_delete_admin on public.comentarios
  for delete to authenticated using (public.is_admin());

-- =============================================================================
-- Arquivos
-- =============================================================================
drop policy if exists arquivos_select_proprio on public.arquivos;
create policy arquivos_select_proprio on public.arquivos
  for select to authenticated
  using (
    deleted_at is null
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.submissions s
         where s.id = submission_id and s.created_by = auth.uid()
      )
    )
  );

drop policy if exists arquivos_insert_proprio on public.arquivos;
create policy arquivos_insert_proprio on public.arquivos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.is_ativo()
    and (
      public.is_admin()
      -- Usuário comum só anexa em submissão própria e ainda em rascunho.
      or exists (
        select 1 from public.submissions s
         where s.id = submission_id
           and s.created_by = auth.uid()
           and s.status = 'rascunho'
      )
    )
  );

drop policy if exists arquivos_admin on public.arquivos;
create policy arquivos_admin on public.arquivos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Notificações
-- =============================================================================
drop policy if exists notificacoes_select on public.notificacoes;
create policy notificacoes_select on public.notificacoes
  for select to authenticated
  using (
    usuario_id = auth.uid()
    -- usuario_id NULL = broadcast administrativo.
    or (usuario_id is null and public.is_admin())
  );

-- Marcar como lida é a única escrita permitida ao destinatário.
drop policy if exists notificacoes_update_propria on public.notificacoes;
create policy notificacoes_update_propria on public.notificacoes
  for update to authenticated
  using (usuario_id = auth.uid() or (usuario_id is null and public.is_admin()))
  with check (usuario_id = auth.uid() or (usuario_id is null and public.is_admin()));

drop policy if exists notificacoes_admin on public.notificacoes;
create policy notificacoes_admin on public.notificacoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Histórico e auditoria :: append-only, leitura exclusiva do admin
--
-- Não há policy de INSERT: as escritas vêm de triggers/RPCs SECURITY DEFINER,
-- que rodam como owner e ignoram RLS. Não há policy de UPDATE/DELETE para
-- ninguém — nem para o admin.
-- =============================================================================
drop policy if exists historico_select_admin on public.historico;
create policy historico_select_admin on public.historico
  for select to authenticated using (public.is_admin());

drop policy if exists auditoria_select_admin on public.auditoria;
create policy auditoria_select_admin on public.auditoria
  for select to authenticated using (public.is_admin());

-- =============================================================================
-- Registro de auditoria pelo app (login, download, exportação...)
-- Único caminho de escrita disponível ao usuário autenticado.
-- =============================================================================
create or replace function public.registrar_auditoria(
  p_acao        public.audit_action,
  p_entidade    text default null,
  p_entidade_id uuid default null,
  p_descricao   text default null,
  p_metadata    jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Autenticação obrigatória.' using errcode = 'insufficient_privilege';
  end if;

  select email into v_email from public.profiles where id = auth.uid();

  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (auth.uid(), v_email, p_acao, p_entidade, p_entidade_id, p_descricao,
     public.request_ip(), public.request_user_agent(), coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- =============================================================================
-- Grants (RLS restringe as linhas; o grant libera a tabela)
-- =============================================================================
grant usage on schema public to anon, authenticated;

grant select on
  public.vw_projetos_listagem,
  public.vw_dashboard_resumo,
  public.vw_projetos_por_secretaria,
  public.vw_projetos_por_fase,
  public.vw_projetos_por_bairro,
  public.vw_projetos_por_risco,
  public.vw_evolucao_mensal,
  public.vw_ranking_secretarias,
  public.vw_ranking_empresas,
  public.vw_projetos_mapa,
  public.vw_submissoes_listagem
to authenticated;

grant execute on function public.registrar_auditoria(public.audit_action, text, uuid, text, jsonb) to authenticated;
grant execute on function public.publicar_versao_formulario(uuid, text) to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.is_admin()  to authenticated;
grant execute on function public.is_ativo()  to authenticated;

-- Sequências usadas por DEFAULT em inserts feitos pelo usuário.
grant usage on sequence public.protocolo_seq      to authenticated;
grant usage on sequence public.projeto_codigo_seq to authenticated;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101001100_storage.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 11 :: Supabase Storage
--
-- Bucket privado `anexos`. Convenção de caminho:
--     anexos/{submission_id}/{uuid}-{nome_sanitizado}
-- O primeiro segmento do path é usado pelas policies para amarrar o objeto à
-- submissão e, por consequência, ao seu dono.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'anexos',
  'anexos',
  false,
  26214400, -- 25 MB
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword',
    'application/vnd.ms-excel',
    'image/png',
    'image/jpeg',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
on conflict (id) do nothing;

-- Dono da submissão referenciada pelo primeiro segmento do path.
create or replace function public.storage_submission_owner(caminho text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, storage, pg_temp
as $$
declare
  v_id uuid;
begin
  v_id := (storage.foldername(caminho))[1]::uuid;
  return (select created_by from public.submissions where id = v_id);
exception
  when others then
    return null;  -- primeiro segmento não é um uuid válido
end;
$$;

-- Leitura: dono do anexo ou administrador.
drop policy if exists anexos_select on storage.objects;
create policy anexos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'anexos'
    and (public.is_admin() or public.storage_submission_owner(name) = auth.uid())
  );

-- Upload: administrador, ou dono de uma submissão ainda em rascunho.
drop policy if exists anexos_insert on storage.objects;
create policy anexos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'anexos'
    and public.is_ativo()
    and (
      public.is_admin()
      or exists (
        select 1 from public.submissions s
         where s.id = (storage.foldername(name))[1]::uuid
           and s.created_by = auth.uid()
           and s.status = 'rascunho'
      )
    )
  );

-- Remoção: só administrador. O usuário "remove" via soft delete em
-- public.arquivos, preservando a trilha de auditoria.
drop policy if exists anexos_delete on storage.objects;
create policy anexos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'anexos' and public.is_admin());

drop policy if exists anexos_update on storage.objects;
create policy anexos_update on storage.objects
  for update to authenticated
  using (bucket_id = 'anexos' and public.is_admin())
  with check (bucket_id = 'anexos' and public.is_admin());


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260101001200_formularios_oficiais.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 12 :: Os três formulários oficiais, convertidos em versão 1 publicada
--
-- Fonte: /formularios/*.docx  (Formulários 01, 02 e 03)
-- Todos os campos, grupos, opções, datas, valores, cronogramas, pendências e
-- observações do documento original estão preservados aqui.
--
-- Vai como MIGRATION (e não como seed) porque são dados institucionais que o
-- ambiente de produção precisa ter, não massa de teste.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers temporários (removidos ao final do arquivo)
-- -----------------------------------------------------------------------------
create or replace function public._seed_secao(
  p_versao uuid, p_ordem int, p_titulo text, p_descricao text default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.form_sections (form_version_id, ordem, titulo, descricao)
  values (p_versao, p_ordem, p_titulo, p_descricao)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public._seed_campo(
  p_secao       uuid,
  p_versao      uuid,
  p_ordem       int,
  p_chave       text,
  p_label       text,
  p_tipo        public.field_type,
  p_obrigatorio boolean default false,
  p_largura     text    default 'full',
  p_config      jsonb   default '{}'::jsonb,
  p_condicional jsonb   default null,
  p_mapeia      text    default null,
  p_ajuda       text    default null,
  p_placeholder text    default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.form_fields (
    form_section_id, form_version_id, ordem, chave, label, tipo, obrigatorio,
    largura, config, condicional, mapeia_projeto, ajuda, placeholder
  ) values (
    p_secao, p_versao, p_ordem, p_chave, p_label, p_tipo, p_obrigatorio,
    p_largura, p_config, p_condicional, p_mapeia, p_ajuda, p_placeholder
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- p_opcoes: [{"valor":"x","rotulo":"X"}, {"valor":"outro","rotulo":"Outro","livre":true}]
create or replace function public._seed_opcoes(p_campo uuid, p_opcoes jsonb)
returns void
language plpgsql as $$
begin
  insert into public.form_field_options (form_field_id, ordem, valor, rotulo, permite_texto_livre)
  select
    p_campo,
    (idx - 1)::int,
    op ->> 'valor',
    op ->> 'rotulo',
    coalesce((op ->> 'livre')::boolean, false)
  from jsonb_array_elements(p_opcoes) with ordinality as t(op, idx);
end;
$$;

-- Blocos reutilizados pelos três formulários -----------------------------------
create or replace function public._seed_identificacao(p_versao uuid, p_ordem int)
returns uuid
language plpgsql as $$
declare v_secao uuid;
begin
  v_secao := public._seed_secao(p_versao, p_ordem, 'Identificação Institucional');

  perform public._seed_campo(v_secao, p_versao, 0, 'secretaria_responsavel', 'Secretaria Responsável',
    'select', true, 'half', '{"fonte": "secretarias"}'::jsonb);
  perform public._seed_campo(v_secao, p_versao, 1, 'email_institucional', 'E-mail Institucional',
    'email', false, 'half');
  perform public._seed_campo(v_secao, p_versao, 2, 'responsavel_preenchimento', 'Responsável pelo Preenchimento',
    'texto', true, 'half');
  perform public._seed_campo(v_secao, p_versao, 3, 'matricula', 'Matrícula', 'texto', false, 'half');
  perform public._seed_campo(v_secao, p_versao, 4, 'data_preenchimento', 'Data de preenchimento',
    'data', true, 'half');

  return v_secao;
end;
$$;

-- =============================================================================
-- FORMULÁRIO 01 :: PROJETOS EM PLANEJAMENTO
-- =============================================================================
do $formulario_01$
declare
  v_form   uuid;
  v_versao uuid;
  v_secao  uuid;
  v_campo  uuid;
begin
  insert into public.forms (slug, nome, descricao, icone, fase_alvo, ordem)
  values (
    'projetos-em-planejamento',
    'Formulário 01 — Projetos em Planejamento',
    'Levantamento de projetos na fase de concepção, estudos e captação de recursos.',
    'ClipboardList',
    'planejamento',
    1
  )
  on conflict (slug) do nothing
  returning id into v_form;

  if v_form is null then
    return;  -- já semeado
  end if;

  insert into public.form_versions (form_id, versao, status, changelog)
  values (v_form, 1, 'rascunho', 'Versão inicial, convertida do formulário oficial em .docx.')
  returning id into v_versao;

  -- 1. Identificação Institucional
  perform public._seed_identificacao(v_versao, 0);

  -- 2. Informações Gerais
  v_secao := public._seed_secao(v_versao, 1, 'Informações Gerais');

  perform public._seed_campo(v_secao, v_versao, 0, 'nome_projeto', 'Nome do Projeto',
    'texto', true, 'full', '{"maxLength": 200}'::jsonb, null, 'nome');
  perform public._seed_campo(v_secao, v_versao, 1, 'objetivo_projeto', 'Objeto do Projeto',
    'texto_longo', false, 'full', '{"maxLength": 2000}'::jsonb, null, 'objetivo');
  perform public._seed_campo(v_secao, v_versao, 2, 'endereco_referencia', 'Endereço / Ponto de Referência',
    'texto', false, 'full', '{}'::jsonb, null, 'endereco');
  perform public._seed_campo(v_secao, v_versao, 3, 'bairro', 'Bairro',
    'select', false, 'half', '{"fonte": "bairros"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 4, 'coordenadas', 'Localização (coordenadas)',
    'coordenadas', false, 'half', '{}'::jsonb, null, 'coordenadas',
    'Clique no mapa ou informe latitude e longitude.');

  v_campo := public._seed_campo(v_secao, v_versao, 5, 'area_tematica', 'Área Temática',
    'radio', true, 'full', '{"colunas": 3}'::jsonb, null, 'area_tematica');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "infraestrutura",           "rotulo": "Infraestrutura"},
    {"valor": "saude",                    "rotulo": "Saúde"},
    {"valor": "educacao",                 "rotulo": "Educação"},
    {"valor": "mobilidade",               "rotulo": "Mobilidade"},
    {"valor": "assistencia_social",       "rotulo": "Assistência Social"},
    {"valor": "esporte",                  "rotulo": "Esporte"},
    {"valor": "cultura",                  "rotulo": "Cultura"},
    {"valor": "meio_ambiente",            "rotulo": "Meio Ambiente"},
    {"valor": "seguranca",                "rotulo": "Segurança"},
    {"valor": "desenvolvimento_economico","rotulo": "Desenvolvimento Econômico"},
    {"valor": "outro",                    "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 6, 'projeto_estruturante', 'Projeto Estruturante?',
    'radio', true, 'half', '{"colunas": 2}'::jsonb, null, 'estruturante');
  perform public._seed_opcoes(v_campo,
    '[{"valor": "sim", "rotulo": "Sim"}, {"valor": "nao", "rotulo": "Não"}]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 7, 'prioridade', 'Prioridade',
    'radio', true, 'half', '{"colunas": 4}'::jsonb, null, 'prioridade');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "muito_alta", "rotulo": "Muito Alta"},
    {"valor": "alta",       "rotulo": "Alta"},
    {"valor": "media",      "rotulo": "Média"},
    {"valor": "baixa",      "rotulo": "Baixa"}
  ]'::jsonb);

  -- 3. Situação Atual
  v_secao := public._seed_secao(v_versao, 2, 'Situação Atual');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'etapa_atual', 'Em qual etapa o Projeto se Encontra?',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "estudo_viabilidade",        "rotulo": "Estudo de viabilidade"},
    {"valor": "levantamentos_preliminares","rotulo": "Levantamentos preliminares"},
    {"valor": "anteprojeto",               "rotulo": "Anteprojeto"},
    {"valor": "projeto_basico",            "rotulo": "Projeto Básico"},
    {"valor": "projeto_executivo",         "rotulo": "Projeto Executivo"},
    {"valor": "orcamento",                 "rotulo": "Orçamento"},
    {"valor": "licenciamento_ambiental",   "rotulo": "Licenciamento Ambiental"},
    {"valor": "regularizacao_fundiaria",   "rotulo": "Regularização Fundiária"},
    {"valor": "aprovacao_orgaos_externos", "rotulo": "Aprovação em órgãos externos"},
    {"valor": "captacao_recursos",         "rotulo": "Captação de recursos"},
    {"valor": "outro",                     "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'percentual_desenvolvimento',
    'Percentual estimado de desenvolvimento', 'percentual', false, 'half',
    '{"min": 0, "max": 100, "step": 0.01}'::jsonb, null, 'percentual_desenvolvimento');

  -- 4. Cronograma
  v_secao := public._seed_secao(v_versao, 3, 'Cronograma');
  perform public._seed_campo(v_secao, v_versao, 0, 'data_conclusao_planejamento',
    'Data prevista para conclusão da fase de planejamento', 'data', false, 'third');
  perform public._seed_campo(v_secao, v_versao, 1, 'previsao_inicio_licitacao',
    'Previsão para início da licitação', 'data', false, 'third');
  perform public._seed_campo(v_secao, v_versao, 2, 'previsao_inicio_obra',
    'Previsão para início da execução', 'data', false, 'third');

  -- 5. Recursos
  v_secao := public._seed_secao(v_versao, 4, 'Recursos');
  perform public._seed_campo(v_secao, v_versao, 0, 'valor_estimado', 'Valor Estimado do Empreendimento',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_estimado');

  v_campo := public._seed_campo(v_secao, v_versao, 1, 'previsto_ppa', 'Previsto em PPA?',
    'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "sim", "rotulo": "Sim"}, {"valor": "nao", "rotulo": "Não"}]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 2, 'fonte_recursos', 'Fonte Prevista dos Recursos',
    'checkbox', false, 'full', '{"colunas": 4}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "tesouro_municipal",  "rotulo": "Tesouro Municipal"},
    {"valor": "estado",             "rotulo": "Estado"},
    {"valor": "uniao",              "rotulo": "União"},
    {"valor": "convenio",           "rotulo": "Convênio"},
    {"valor": "financiamento",      "rotulo": "Financiamento"},
    {"valor": "emenda_parlamentar", "rotulo": "Emenda Parlamentar"},
    {"valor": "ppp",                "rotulo": "PPP"},
    {"valor": "nao_definida",       "rotulo": "Ainda não definida"}
  ]'::jsonb);

  -- 6. Pendências
  v_secao := public._seed_secao(v_versao, 5, 'Pendências');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'existe_entrave', 'Existe algum entrave?',
    'radio', true, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 1, 'tipos_entrave', 'Se sim, marque:',
    'checkbox', false, 'full', '{"colunas": 3}'::jsonb,
    '{"campo": "existe_entrave", "operador": "igual", "valor": "sim"}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "desapropriacao",                "rotulo": "Desapropriação"},
    {"valor": "regularizacao_fundiaria",       "rotulo": "Regularização Fundiária"},
    {"valor": "licenciamento",                 "rotulo": "Licenciamento (ambiental ou demais)"},
    {"valor": "projeto",                       "rotulo": "Projeto (elaboração ou alteração)"},
    {"valor": "orcamento_captacao",            "rotulo": "Orçamento / Captação de Recursos"},
    {"valor": "aprovacao_tecnica",             "rotulo": "Aprovação Técnica / Órgãos Externos"},
    {"valor": "decisao_administrativa",        "rotulo": "Decisão Administrativa"},
    {"valor": "questoes_judiciais",            "rotulo": "Questões Judiciais"},
    {"valor": "interferencias_concessionarias","rotulo": "Interferências de Concessionárias"},
    {"valor": "condicoes_climaticas",          "rotulo": "Condições Climáticas"},
    {"valor": "dependencia_outro_orgao",       "rotulo": "Dependência de outro órgão"},
    {"valor": "outro",                         "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 2, 'descricao_pendencias', 'Descreva as pendências',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 6}'::jsonb,
    '{"campo": "existe_entrave", "operador": "igual", "valor": "sim"}'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 3, 'dependencia_outro_orgao',
    'Existe dependência de outro órgão?', 'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 4, 'qual_orgao', 'Qual?',
    'texto', false, 'half', '{}'::jsonb,
    '{"campo": "dependencia_outro_orgao", "operador": "igual", "valor": "sim"}'::jsonb);

  -- 7. Observações gerais
  v_secao := public._seed_secao(v_versao, 6, 'Observações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'observacoes', 'Observações gerais',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 8}'::jsonb);

  -- Publica a versão 1.
  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         schema_snapshot = public.montar_schema_snapshot(v_versao)
   where id = v_versao;
end;
$formulario_01$;

-- =============================================================================
-- FORMULÁRIO 02 :: PROJETOS EM LICITAÇÃO
-- =============================================================================
do $formulario_02$
declare
  v_form   uuid;
  v_versao uuid;
  v_secao  uuid;
  v_campo  uuid;
begin
  insert into public.forms (slug, nome, descricao, icone, fase_alvo, ordem)
  values (
    'projetos-em-licitacao',
    'Formulário 02 — Projetos em Licitação',
    'Acompanhamento de processos licitatórios, valores e cronograma de contratação.',
    'Gavel',
    'licitacao',
    2
  )
  on conflict (slug) do nothing
  returning id into v_form;

  if v_form is null then
    return;
  end if;

  insert into public.form_versions (form_id, versao, status, changelog)
  values (v_form, 1, 'rascunho', 'Versão inicial, convertida do formulário oficial em .docx.')
  returning id into v_versao;

  -- 1. Identificação Institucional
  perform public._seed_identificacao(v_versao, 0);

  -- 2. Informações Gerais
  v_secao := public._seed_secao(v_versao, 1, 'Informações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'nome_projeto', 'Nome do Projeto',
    'texto', true, 'full', '{"maxLength": 200}'::jsonb, null, 'nome');
  perform public._seed_campo(v_secao, v_versao, 1, 'endereco_referencia', 'Endereço / Ponto de Referência',
    'texto', false, 'full', '{}'::jsonb, null, 'endereco');
  perform public._seed_campo(v_secao, v_versao, 2, 'bairro', 'Bairro',
    'select', false, 'half', '{"fonte": "bairros"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'coordenadas', 'Localização (coordenadas)',
    'coordenadas', false, 'half', '{}'::jsonb, null, 'coordenadas');

  -- 3. Situação da Licitação
  v_secao := public._seed_secao(v_versao, 2, 'Situação da Licitação');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'status_licitacao', 'Status',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "edital_em_elaboracao",    "rotulo": "Edital em elaboração"},
    {"valor": "edital_publicado",        "rotulo": "Edital publicado"},
    {"valor": "recebimento_propostas",   "rotulo": "Recebimento de propostas"},
    {"valor": "em_julgamento",           "rotulo": "Em julgamento"},
    {"valor": "homologado",              "rotulo": "Homologado"},
    {"valor": "licitado",                "rotulo": "Licitado"},
    {"valor": "contrato_em_elaboracao",  "rotulo": "Contrato em elaboração"},
    {"valor": "ordem_servico_pendente",  "rotulo": "Ordem de serviço pendente"},
    {"valor": "ordem_servico_emitida",   "rotulo": "Ordem de serviço emitida"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'numero_processo', 'Número do Processo',
    'texto', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 2, 'link_portal_compras',
    'Número/link do processo no portal de compras', 'url', false, 'half', '{}'::jsonb, null, null,
    'Informe a URL completa, iniciando por https://');

  v_campo := public._seed_campo(v_secao, v_versao, 3, 'modalidade', 'Modalidade',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "concorrencia",    "rotulo": "Concorrência"},
    {"valor": "pregao",          "rotulo": "Pregão"},
    {"valor": "rdc",             "rotulo": "RDC"},
    {"valor": "dispensa",        "rotulo": "Dispensa"},
    {"valor": "inexigibilidade", "rotulo": "Inexigibilidade"},
    {"valor": "outro",           "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  -- 4. Valores
  v_secao := public._seed_secao(v_versao, 3, 'Valores');
  perform public._seed_campo(v_secao, v_versao, 0, 'valor_orcado', 'Valor Orçado',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_orcado');
  perform public._seed_campo(v_secao, v_versao, 1, 'valor_contratado', 'Valor Contratado (caso exista)',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_contratado');
  perform public._seed_campo(v_secao, v_versao, 2, 'empresa_vencedora', 'Empresa Vencedora',
    'select', false, 'half', '{"fonte": "empresas"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'cnpj_empresa', 'CNPJ da Empresa Vencedora',
    'cnpj', false, 'half', '{"mascara": "00.000.000/0000-00"}'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 4, 'previsto_ppa', 'Previsto em PPA?',
    'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "sim", "rotulo": "Sim"}, {"valor": "nao", "rotulo": "Não"}]'::jsonb);

  -- 5. Cronograma
  v_secao := public._seed_secao(v_versao, 4, 'Cronograma');
  perform public._seed_campo(v_secao, v_versao, 0, 'publicacao_edital', 'Publicação do edital',
    'data', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 1, 'homologacao_prevista', 'Homologação prevista',
    'data', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 2, 'assinatura_contrato', 'Assinatura do contrato',
    'data', false, 'half');
  -- Sem mapeia_projeto: é uma PREVISÃO. Só o Formulário 03 grava
  -- projetos.data_inicio, com a data em que a obra de fato começou.
  perform public._seed_campo(v_secao, v_versao, 3, 'previsao_inicio_obra', 'Previsão de início da execução',
    'data', false, 'half');

  -- 6. Situação
  v_secao := public._seed_secao(v_versao, 5, 'Situação');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'existe_recurso_inicio_obras',
    'Existe recurso para início da execução?', 'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  -- 7. Pendências
  v_secao := public._seed_secao(v_versao, 6, 'Pendências');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'pendencias_licitacao', 'Marque as existentes',
    'checkbox', false, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "juridica",         "rotulo": "Jurídica"},
    {"valor": "impugnacao",       "rotulo": "Impugnação"},
    {"valor": "suspensao",        "rotulo": "Suspensão"},
    {"valor": "tecnica",          "rotulo": "Técnica"},
    {"valor": "financeira",       "rotulo": "Financeira"},
    {"valor": "orcamentaria",     "rotulo": "Orçamentária"},
    {"valor": "ambiental",        "rotulo": "Ambiental"},
    {"valor": "tribunal_contas",  "rotulo": "Tribunal de Contas"},
    {"valor": "licenciamento",    "rotulo": "Licenciamento"},
    {"valor": "desapropriacao",   "rotulo": "Desapropriação"},
    {"valor": "outro",            "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'descricao_pendencias', 'Descreva',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 6}'::jsonb);

  -- 8. Observações Gerais
  v_secao := public._seed_secao(v_versao, 7, 'Observações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'observacoes', 'Observações gerais',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 8}'::jsonb);

  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         schema_snapshot = public.montar_schema_snapshot(v_versao)
   where id = v_versao;
end;
$formulario_02$;

-- =============================================================================
-- FORMULÁRIO 03 :: OBRAS EM EXECUÇÃO
-- =============================================================================
do $formulario_03$
declare
  v_form   uuid;
  v_versao uuid;
  v_secao  uuid;
  v_campo  uuid;
begin
  insert into public.forms (slug, nome, descricao, icone, fase_alvo, ordem)
  values (
    'obras-em-execucao',
    'Formulário 03 — Projetos em Execução',
    'Monitoramento físico-financeiro, entraves e riscos das obras em andamento.',
    'HardHat',
    'execucao',
    3
  )
  on conflict (slug) do nothing
  returning id into v_form;

  if v_form is null then
    return;
  end if;

  insert into public.form_versions (form_id, versao, status, changelog)
  values (v_form, 1, 'rascunho', 'Versão inicial, convertida do formulário oficial em .docx.')
  returning id into v_versao;

  -- 1. Identificação Institucional
  perform public._seed_identificacao(v_versao, 0);

  -- 2. Informações Gerais
  v_secao := public._seed_secao(v_versao, 1, 'Informações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'nome_projeto', 'Nome do Projeto',
    'texto', true, 'full', '{"maxLength": 200}'::jsonb, null, 'nome');
  perform public._seed_campo(v_secao, v_versao, 1, 'endereco_referencia', 'Endereço / Ponto de Referência',
    'texto', false, 'full', '{}'::jsonb, null, 'endereco');
  perform public._seed_campo(v_secao, v_versao, 2, 'bairro', 'Bairro',
    'select', false, 'half', '{"fonte": "bairros"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'coordenadas', 'Localização (coordenadas)',
    'coordenadas', false, 'half', '{}'::jsonb, null, 'coordenadas');
  perform public._seed_campo(v_secao, v_versao, 4, 'empresa_executora', 'Empresa Executora / Contratada',
    'select', false, 'half', '{"fonte": "empresas"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 5, 'cnpj_empresa', 'CNPJ da Empresa Executora',
    'cnpj', false, 'half', '{"mascara": "00.000.000/0000-00"}'::jsonb);

  -- 3. Situação da Obra
  v_secao := public._seed_secao(v_versao, 2, 'Situação do Projeto');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'status_obra', 'Status',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "mobilizacao",             "rotulo": "Mobilização"},
    {"valor": "em_execucao",             "rotulo": "Em execução"},
    {"valor": "paralisada",              "rotulo": "Paralisada"},
    {"valor": "em_fase_conclusao",       "rotulo": "Em fase de conclusão"},
    {"valor": "recebimento_provisorio",  "rotulo": "Recebimento provisório"},
    {"valor": "recebimento_definitivo",  "rotulo": "Recebimento definitivo"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'data_inicio', 'Data de início',
    'data', false, 'third', '{}'::jsonb, null, 'data_inicio');
  perform public._seed_campo(v_secao, v_versao, 2, 'prazo_contratual_meses', 'Prazo contratual (meses)',
    'inteiro', false, 'third', '{"min": 0, "max": 600}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'data_prevista_conclusao', 'Data prevista de conclusão',
    'data', false, 'third', '{}'::jsonb, null, 'data_prevista_conclusao');

  -- 4. Evolução
  v_secao := public._seed_secao(v_versao, 3, 'Evolução');
  perform public._seed_campo(v_secao, v_versao, 0, 'percentual_fisico', 'Percentual físico executado',
    'percentual', true, 'half', '{"min": 0, "max": 100, "step": 0.01}'::jsonb, null, 'percentual_fisico');
  perform public._seed_campo(v_secao, v_versao, 1, 'percentual_financeiro', 'Percentual financeiro executado',
    'percentual', true, 'half', '{"min": 0, "max": 100, "step": 0.01}'::jsonb, null, 'percentual_financeiro');

  -- 5. Valores
  v_secao := public._seed_secao(v_versao, 4, 'Valores');
  perform public._seed_campo(v_secao, v_versao, 0, 'valor_contratado', 'Valor Contratado',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_contratado');
  perform public._seed_campo(v_secao, v_versao, 1, 'valor_executado', 'Valor Executado',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_executado');
  perform public._seed_campo(v_secao, v_versao, 2, 'numero_ultima_medicao', 'Nº da última medição aprovada',
    'texto', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 3, 'data_medicao', 'Data da medição',
    'data', false, 'half');

  v_campo := public._seed_campo(v_secao, v_versao, 4, 'aditivos', 'Aditivos',
    'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 5, 'valor_aditivos', 'Valor total dos aditivos',
    'moeda', false, 'half', '{"min": 0}'::jsonb,
    '{"campo": "aditivos", "operador": "igual", "valor": "sim"}'::jsonb, 'valor_aditivos');

  -- 6. Cronograma
  v_secao := public._seed_secao(v_versao, 5, 'Cronograma');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'situacao_cronograma', 'Situação do Cronograma',
    'radio', true, 'full', '{"colunas": 2}'::jsonb, null, 'situacao_cronograma');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "adiantado",            "rotulo": "Adiantado"},
    {"valor": "no_prazo",             "rotulo": "Dentro do prazo"},
    {"valor": "pequeno_atraso",       "rotulo": "Pequeno atraso"},
    {"valor": "atraso_significativo", "rotulo": "Atraso significativo"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'dias_atraso', 'Dias de atraso',
    'inteiro', false, 'half', '{"min": 0}'::jsonb, null, 'dias_atraso',
    'Em relação ao cronograma vigente, considerando aditivos, se houver.');

  -- 7. Principais Entraves
  v_secao := public._seed_secao(v_versao, 6, 'Principais Entraves');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'tipos_entrave', 'Marque os existentes',
    'checkbox', false, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "desapropriacao",                "rotulo": "Desapropriação"},
    {"valor": "regularizacao_fundiaria",       "rotulo": "Regularização Fundiária"},
    {"valor": "licenciamento",                 "rotulo": "Licenciamento (ambiental ou demais)"},
    {"valor": "projeto",                       "rotulo": "Projeto (elaboração ou alteração)"},
    {"valor": "orcamento_captacao",            "rotulo": "Orçamento / Captação de Recursos"},
    {"valor": "aprovacao_tecnica",             "rotulo": "Aprovação Técnica / Órgãos Externos"},
    {"valor": "decisao_administrativa",        "rotulo": "Decisão Administrativa"},
    {"valor": "questoes_judiciais",            "rotulo": "Questões Judiciais"},
    {"valor": "interferencias_concessionarias","rotulo": "Interferências de Concessionárias"},
    {"valor": "condicoes_climaticas",          "rotulo": "Condições Climáticas"},
    {"valor": "dependencia_outro_orgao",       "rotulo": "Dependência de outro órgão"},
    {"valor": "outro",                         "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'descricao_entraves', 'Descreva',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 6}'::jsonb);

  -- 8. Risco
  v_secao := public._seed_secao(v_versao, 7, 'Risco');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'risco',
    'O empreendimento encontra-se em risco?', 'radio', true, 'full', '{"colunas": 4}'::jsonb,
    null, 'risco');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "nenhum", "rotulo": "Não"},
    {"valor": "baixo",  "rotulo": "Baixo"},
    {"valor": "medio",  "rotulo": "Médio"},
    {"valor": "alto",   "rotulo": "Alto"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'descricao_risco', 'Caso exista risco, explique',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 5}'::jsonb,
    '{"campo": "risco", "operador": "diferente", "valor": "nenhum"}'::jsonb);

  -- 9. Observações gerais
  v_secao := public._seed_secao(v_versao, 8, 'Observações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'observacoes', 'Observações gerais',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 8}'::jsonb);

  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         schema_snapshot = public.montar_schema_snapshot(v_versao)
   where id = v_versao;
end;
$formulario_03$;

-- -----------------------------------------------------------------------------
drop function public._seed_identificacao(uuid, int);
drop function public._seed_opcoes(uuid, jsonb);
drop function public._seed_campo(uuid, uuid, int, text, text, public.field_type, boolean, text, jsonb, jsonb, text, text, text);
drop function public._seed_secao(uuid, int, text, text);


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260102000000_links_publicos.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 16 :: Links públicos por secretaria
--
-- Permite que uma secretaria preencha um formulário SEM login, através de uma
-- URL com token: /f/{token}
--
-- Princípio de segurança: o papel `anon` NÃO recebe acesso a nenhuma tabela.
-- Toda a interação acontece por duas funções SECURITY DEFINER que validam o
-- token antes de qualquer leitura ou escrita. Se o token for inválido,
-- revogado, expirado ou esgotado, a função levanta exceção — não há caminho
-- alternativo para chegar aos dados.
--
-- Submissões anônimas entram como 'em_analise' e NÃO criam projeto. Só depois
-- que um administrador aprova (-> 'aprovado') elas alimentam o dashboard.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- links_publicos
-- -----------------------------------------------------------------------------
create table if not exists public.links_publicos (
  id            uuid primary key default gen_random_uuid(),
  -- 32 caracteres hex = 128 bits. Não é adivinhável por força bruta.
  token         text not null default encode(extensions.gen_random_bytes(16), 'hex'),

  form_id       uuid not null references public.forms       (id) on delete cascade,
  secretaria_id uuid not null references public.secretarias (id) on delete restrict,

  descricao     text,
  ativo         boolean not null default true,
  expira_em     timestamptz,
  -- NULL = ilimitado.
  max_usos      int,
  usos          int not null default 0,

  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint links_publicos_token_unico unique (token),
  constraint links_publicos_token_fmt   check (token ~ '^[a-f0-9]{32}$'),
  constraint links_publicos_max_usos_pos check (max_usos is null or max_usos > 0),
  constraint links_publicos_usos_nao_neg check (usos >= 0)
);

create index if not exists links_publicos_form_idx       on public.links_publicos (form_id);
create index if not exists links_publicos_secretaria_idx on public.links_publicos (secretaria_id);
create index if not exists links_publicos_ativo_idx      on public.links_publicos (ativo) where ativo;

comment on table public.links_publicos is
  'URL tokenizada que permite preencher um formulário sem login, em nome de uma secretaria.';
comment on column public.links_publicos.usos is
  'Incrementado a cada envio bem-sucedido. Comparado com max_usos.';

drop trigger if exists links_publicos_set_updated_at on public.links_publicos;
create trigger links_publicos_set_updated_at
  before update on public.links_publicos
  for each row execute function public.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- submissions :: passa a aceitar autoria anônima
-- -----------------------------------------------------------------------------
alter table public.submissions
  alter column created_by drop not null;

alter table public.submissions
  add column if not exists link_publico_id uuid references public.links_publicos (id) on delete set null,
  -- Identificação declarada por quem preencheu. NÃO é verificada: serve para
  -- contato e rastreio, jamais para autorização.
  add column if not exists preenchido_por_nome  text,
  add column if not exists preenchido_por_email text;

create index if not exists submissions_link_publico_idx on public.submissions (link_publico_id);

do $$ begin
  alter table public.submissions
    add constraint submissions_autoria_exclusiva check (
      (created_by is not null and link_publico_id is null) or
      (created_by is null and link_publico_id is not null)
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  -- Uma submissão anônima nunca é rascunho: não há a quem devolver o rascunho.
  alter table public.submissions
    add constraint submissions_anonima_nao_rascunho check (
      link_publico_id is null or status <> 'rascunho'
    );
exception when duplicate_object then null;
end $$;

comment on column public.submissions.link_publico_id is
  'Preenchido quando a submissão veio de um link público. Exclui created_by.';
comment on column public.submissions.preenchido_por_nome is
  'Auto-declarado. Não autentica ninguém.';

-- -----------------------------------------------------------------------------
-- Promoção para projeto: só o que foi conferido
--
-- Antes: qualquer status <> 'rascunho' promovia. Isso faria uma submissão
-- anônima 'em_analise' criar projeto e contaminar o dashboard antes de
-- qualquer revisão. Agora só 'enviado' (autenticado) e 'aprovado' (moderado).
-- -----------------------------------------------------------------------------
drop trigger if exists submissions_promover_projeto on public.submissions;
create trigger submissions_promover_projeto
  after insert or update of status, dados on public.submissions
  for each row
  when (new.status in ('enviado', 'aprovado'))
  execute function public.tg_promover_para_projeto();

-- Ajusta a guarda interna da função para o mesmo critério.
create or replace function public.tg_promover_para_projeto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  patch        jsonb := '{}'::jsonb;
  r            record;
  bruto        jsonb;
  v_projeto_id uuid := new.projeto_id;
  v_fase       public.projeto_fase;
  v_nome       text;
begin
  -- Só promove o que já foi conferido: envio autenticado, ou aprovação de um
  -- envio anônimo. 'em_analise' e 'devolvido' jamais chegam ao dashboard.
  if new.status not in ('enviado', 'aprovado') then
    return new;
  end if;

  for r in
    select ff.chave, ff.mapeia_projeto, ff.tipo
      from public.form_fields ff
     where ff.form_version_id = new.form_version_id
       and ff.mapeia_projeto is not null
  loop
    bruto := new.dados -> r.chave;
    continue when not public.valor_preenchido(bruto);

    if r.mapeia_projeto = 'coordenadas' then
      patch := patch
        || jsonb_build_object('latitude',  bruto -> 'lat')
        || jsonb_build_object('longitude', bruto -> 'lng');
    else
      patch := patch || jsonb_build_object(r.mapeia_projeto, bruto);
    end if;
  end loop;

  select f.fase_alvo into v_fase
    from public.forms f where f.id = new.form_id;

  v_nome := coalesce(nullif(btrim(patch ->> 'nome'), ''), 'Projeto ' || new.protocolo);

  if v_projeto_id is null then
    insert into public.projetos (nome, secretaria_id, empresa_id, bairro_id, fase, created_by)
    values (v_nome, new.secretaria_id, new.empresa_id, new.bairro_id,
            coalesce(v_fase, 'planejamento'), new.created_by)
    returning id into v_projeto_id;

    update public.submissions set projeto_id = v_projeto_id where id = new.id;
  end if;

  update public.projetos p set
    nome     = coalesce(nullif(btrim(patch ->> 'nome'), ''), p.nome),
    objetivo = coalesce(patch ->> 'objetivo', p.objetivo),
    endereco = coalesce(patch ->> 'endereco', p.endereco),

    latitude  = coalesce(public.try_numeric(patch ->> 'latitude'),  p.latitude),
    longitude = coalesce(public.try_numeric(patch ->> 'longitude'), p.longitude),

    area_tematica = coalesce(patch ->> 'area_tematica', p.area_tematica),
    estruturante  = coalesce(public.try_bool(patch ->> 'estruturante'), p.estruturante),

    prioridade = coalesce(
      (select v::public.prioridade from (select patch ->> 'prioridade' as v) t
        where t.v = any (enum_range(null::public.prioridade)::text[])),
      p.prioridade
    ),
    risco = coalesce(
      (select v::public.nivel_risco from (select patch ->> 'risco' as v) t
        where t.v = any (enum_range(null::public.nivel_risco)::text[])),
      p.risco
    ),
    situacao_cronograma = coalesce(
      (select v::public.situacao_cronograma from (select patch ->> 'situacao_cronograma' as v) t
        where t.v = any (enum_range(null::public.situacao_cronograma)::text[])),
      p.situacao_cronograma
    ),

    percentual_desenvolvimento = coalesce(public.try_numeric(patch ->> 'percentual_desenvolvimento'), p.percentual_desenvolvimento),
    percentual_fisico          = coalesce(public.try_numeric(patch ->> 'percentual_fisico'),          p.percentual_fisico),
    percentual_financeiro      = coalesce(public.try_numeric(patch ->> 'percentual_financeiro'),      p.percentual_financeiro),

    valor_estimado   = coalesce(public.try_numeric(patch ->> 'valor_estimado'),   p.valor_estimado),
    valor_orcado     = coalesce(public.try_numeric(patch ->> 'valor_orcado'),     p.valor_orcado),
    valor_contratado = coalesce(public.try_numeric(patch ->> 'valor_contratado'), p.valor_contratado),
    valor_executado  = coalesce(public.try_numeric(patch ->> 'valor_executado'),  p.valor_executado),
    valor_aditivos   = coalesce(public.try_numeric(patch ->> 'valor_aditivos'),   p.valor_aditivos),

    data_inicio             = coalesce(public.try_date(patch ->> 'data_inicio'),             p.data_inicio),
    data_prevista_conclusao = coalesce(public.try_date(patch ->> 'data_prevista_conclusao'), p.data_prevista_conclusao),
    dias_atraso             = coalesce(public.try_numeric(patch ->> 'dias_atraso')::int,     p.dias_atraso),

    fase = case
      when p.fase = 'concluido' then p.fase
      else coalesce(v_fase, p.fase)
    end,

    secretaria_id = coalesce(new.secretaria_id, p.secretaria_id),
    empresa_id    = coalesce(new.empresa_id,    p.empresa_id),
    bairro_id     = coalesce(new.bairro_id,     p.bairro_id),

    ultima_atualizacao = now()
  where p.id = v_projeto_id;

  insert into public.projeto_eventos (projeto_id, tipo, titulo, descricao, usuario_id, metadata)
  select
    v_projeto_id,
    'submissao',
    format('Formulário "%s" %s', f.nome,
           case when new.status = 'aprovado' then 'aprovado' else 'enviado' end),
    'Protocolo ' || new.protocolo,
    new.created_by,
    jsonb_build_object('submission_id', new.id, 'protocolo', new.protocolo,
                       'anonima', new.link_publico_id is not null)
  from public.forms f where f.id = new.form_id;

  return new;
end;
$$;

-- Notificação: avisar também quando algo entra na fila de moderação.
create or replace function public.tg_notificar_submissao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_autor text;
begin
  if tg_op = 'UPDATE' and old.status = new.status then
    return new;
  end if;

  if new.status not in ('enviado', 'em_analise') then
    return new;
  end if;

  if new.created_by is not null then
    select coalesce(nullif(pr.nome_completo, ''), pr.email) into v_autor
      from public.profiles pr where pr.id = new.created_by;
  else
    v_autor := coalesce(nullif(new.preenchido_por_nome, ''), 'Envio por link público');
  end if;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
  select
    null,
    'formulario_enviado',
    case when new.status = 'em_analise'
         then 'Submissão aguardando análise'
         else 'Novo formulário enviado' end,
    format('%s enviou "%s" (protocolo %s).', v_autor, f.nome, new.protocolo),
    'submissions',
    new.id,
    '/admin/submissoes'
  from public.forms f where f.id = new.form_id;

  return new;
end;
$$;

-- =============================================================================
-- Validação do token
-- =============================================================================
create or replace function public.link_publico_valido(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.links_publicos l
     where l.token = p_token
       and l.ativo
       and (l.expira_em is null or l.expira_em > now())
       and (l.max_usos is null or l.usos < l.max_usos)
  );
$$;

-- =============================================================================
-- RPC 1 :: o formulário visto por quem tem o token
--
-- Devolve o snapshot congelado da versão publicada, a secretaria dona do link
-- e as opções dos campos com `config.fonte`. O anônimo nunca lê essas tabelas
-- diretamente — por isso a lista de empresas não fica exposta na internet.
-- =============================================================================
create or replace function public.obter_formulario_publico(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_link   record;
  v_versao record;
  v_form   record;
begin
  select * into v_link
    from public.links_publicos l
   where l.token = p_token;

  if not found then
    raise exception 'Link inválido.' using errcode = 'no_data_found';
  end if;
  if not v_link.ativo then
    raise exception 'Este link foi revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select * into v_form from public.forms f where f.id = v_link.form_id and f.ativo;
  if not found then
    raise exception 'Formulário indisponível.' using errcode = 'no_data_found';
  end if;

  select * into v_versao
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found or v_versao.schema_snapshot is null then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  return jsonb_build_object(
    'form_id',         v_form.id,
    'form_nome',       v_form.nome,
    'form_slug',       v_form.slug,
    'form_version_id', v_versao.id,
    'versao',          v_versao.versao,
    'schema',          v_versao.schema_snapshot,
    'secretaria', (
      select jsonb_build_object('id', s.id, 'nome', s.nome, 'sigla', s.sigla)
        from public.secretarias s where s.id = v_link.secretaria_id
    ),
    'opcoes', jsonb_build_object(
      'bairros', coalesce((
        select jsonb_agg(jsonb_build_object('valor', b.id, 'rotulo', b.nome) order by b.nome)
          from public.bairros b where b.ativo
      ), '[]'::jsonb),
      'empresas', coalesce((
        select jsonb_agg(jsonb_build_object('valor', e.id, 'rotulo', e.razao_social) order by e.razao_social)
          from public.empresas e where e.ativo
      ), '[]'::jsonb),
      'secretarias', coalesce((
        select jsonb_agg(jsonb_build_object('valor', s.id, 'rotulo', s.sigla || ' — ' || s.nome) order by s.nome)
          from public.secretarias s where s.ativo
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- =============================================================================
-- RPC 2 :: envio anônimo
--
-- Insere com status 'em_analise'. O trigger de promoção ignora esse status,
-- então nada chega ao dashboard antes da aprovação de um administrador.
-- =============================================================================
create or replace function public.enviar_submissao_publica(
  p_token  text,
  p_dados  jsonb,
  p_nome   text,
  p_email  text,
  p_bairro_id  uuid default null,
  p_empresa_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link      record;
  v_versao_id uuid;
  v_sub       record;
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' or p_dados = '{}'::jsonb then
    raise exception 'Nenhuma resposta enviada.' using errcode = 'check_violation';
  end if;

  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe o nome de quem preencheu.' using errcode = 'check_violation';
  end if;

  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.' using errcode = 'check_violation';
  end if;

  -- FOR UPDATE serializa o incremento de `usos`: dois envios simultâneos no
  -- último uso disponível não passam os dois.
  select * into v_link
    from public.links_publicos l
   where l.token = p_token
   for update;

  if not found or not v_link.ativo then
    raise exception 'Link inválido ou revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select fv.id into v_versao_id
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  insert into public.submissions (
    form_id, form_version_id, link_publico_id, status, dados,
    secretaria_id, bairro_id, empresa_id,
    preenchido_por_nome, preenchido_por_email, submitted_at
  ) values (
    v_link.form_id, v_versao_id, v_link.id, 'em_analise', p_dados,
    v_link.secretaria_id, p_bairro_id, p_empresa_id,
    btrim(p_nome), lower(btrim(p_email)), now()
  )
  returning * into v_sub;

  update public.links_publicos set usos = usos + 1 where id = v_link.id;

  -- registrar_auditoria() exige auth.uid(); aqui não há usuário autenticado.
  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (null, lower(btrim(p_email)), 'criacao', 'submissions', v_sub.id,
     format('Envio por link público (protocolo %s).', v_sub.protocolo),
     public.request_ip(), public.request_user_agent(),
     jsonb_build_object('link_publico_id', v_link.id, 'token_sufixo', right(p_token, 6)));

  return jsonb_build_object('protocolo', v_sub.protocolo, 'submission_id', v_sub.id);
end;
$$;

-- =============================================================================
-- Moderação
-- =============================================================================
create or replace function public.aprovar_submissao(p_submission_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem aprovar.' using errcode = 'insufficient_privilege';
  end if;

  update public.submissions
     set status = 'aprovado'
   where id = p_submission_id
     and status in ('em_analise', 'enviado');

  if not found then
    raise exception 'Submissão não encontrada ou já processada.' using errcode = 'no_data_found';
  end if;
end;
$$;

create or replace function public.devolver_submissao(p_submission_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem devolver.' using errcode = 'insufficient_privilege';
  end if;

  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo da devolução.' using errcode = 'check_violation';
  end if;

  update public.submissions
     set status = 'devolvido', motivo_devolucao = btrim(p_motivo)
   where id = p_submission_id
     and status in ('em_analise', 'enviado');

  if not found then
    raise exception 'Submissão não encontrada ou já processada.' using errcode = 'no_data_found';
  end if;
end;
$$;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.links_publicos enable row level security;

drop policy if exists links_publicos_admin on public.links_publicos;
create policy links_publicos_admin on public.links_publicos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- O papel `anon` NÃO recebe policy alguma, em nenhuma tabela. O acesso público
-- existe somente através das funções SECURITY DEFINER abaixo.
grant execute on function public.obter_formulario_publico(text) to anon, authenticated;
grant execute on function public.enviar_submissao_publica(text, jsonb, text, text, uuid, uuid) to anon, authenticated;
grant execute on function public.link_publico_valido(text) to anon, authenticated;

grant execute on function public.aprovar_submissao(uuid)          to authenticated;
grant execute on function public.devolver_submissao(uuid, text)   to authenticated;

-- =============================================================================
-- Storage :: upload anônimo em publico/{token}/...
-- =============================================================================
drop policy if exists anexos_insert_publico on storage.objects;
create policy anexos_insert_publico on storage.objects
  for insert to anon
  with check (
    bucket_id = 'anexos'
    and (storage.foldername(name))[1] = 'publico'
    and public.link_publico_valido((storage.foldername(name))[2])
  );

comment on function public.enviar_submissao_publica is
  'Único caminho de escrita disponível ao papel anon. Valida o token e grava em em_analise.';

-- =============================================================================
-- vw_submissoes_listagem :: passa a enxergar as submissões anônimas
--
-- A versão original fazia INNER JOIN com `profiles`. Como uma submissão vinda
-- de link público tem `created_by` NULL, ela simplesmente NÃO APARECERIA na
-- fila de moderação nem nas exportações. LEFT JOIN corrige.
--
-- As colunas novas vão no FIM: `create or replace view` exige que as colunas
-- existentes mantenham nome, tipo e ordem.
-- =============================================================================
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

  s.nome  as secretaria_nome,
  s.sigla as secretaria_sigla,

  -- Autor autenticado, ou quem se declarou no formulário público.
  coalesce(pr.nome_completo, sub.preenchido_por_nome)  as autor_nome,
  coalesce(pr.email,         sub.preenchido_por_email) as autor_email,

  sub.link_publico_id,
  (sub.link_publico_id is not null) as anonima,
  sub.motivo_devolucao
from public.submissions sub
join public.forms         f  on f.id  = sub.form_id
join public.form_versions fv on fv.id = sub.form_version_id
left join public.profiles    pr on pr.id = sub.created_by
left join public.projetos    p  on p.id  = sub.projeto_id
left join public.secretarias s  on s.id  = sub.secretaria_id;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260103000000_links_por_projeto.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 17 :: Links amarrados a um projeto (progressão de fases)
--
-- Um link público pode, agora, apontar para um PROJETO específico. Quando
-- aponta:
--   · o envio ATUALIZA aquele projeto (após aprovação) em vez de criar outro;
--   · a fase do projeto avança conforme o formulário respondido;
--   · os campos de "Informações Gerais" já vêm preenchidos a partir da última
--     submissão do projeto — a pessoa só preenche o que é novo daquela fase.
--
-- Todo o histórico é preservado: cada envio continua sendo um registro imutável
-- em `submissions`, ligado à sua versão de formulário.
-- =============================================================================

alter table public.links_publicos
  add column if not exists projeto_id uuid references public.projetos (id) on delete cascade;

create index if not exists links_publicos_projeto_idx
  on public.links_publicos (projeto_id) where projeto_id is not null;

comment on column public.links_publicos.projeto_id is
  'Quando preenchido, os envios deste link atualizam este projeto (progressão de fase) em vez de criar um novo.';

-- -----------------------------------------------------------------------------
-- Pré-preenchimento: Informações Gerais da última submissão do projeto
--
-- Chaves compartilhadas pelos três formulários na seção "Informações Gerais".
-- São as únicas promovidas para a nova fase; identificação e campos específicos
-- da fase ficam em branco.
-- -----------------------------------------------------------------------------
create or replace function public.prefill_informacoes_gerais(p_projeto_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with ultima as (
    select s.dados
      from public.submissions s
     where s.projeto_id = p_projeto_id
       and s.status <> 'rascunho'
     order by s.created_at desc
     limit 1
  )
  select coalesce(
    (
      select jsonb_object_agg(e.key, e.value)
        from ultima, jsonb_each(ultima.dados) as e
       where e.key in (
         'nome_projeto', 'objetivo_projeto', 'endereco_referencia', 'bairro', 'coordenadas'
       )
         and public.valor_preenchido(e.value)
    ),
    '{}'::jsonb
  );
$$;

comment on function public.prefill_informacoes_gerais is
  'Valores da seção Informações Gerais (nome, objetivo, endereço, bairro, coordenadas) da submissão mais recente do projeto.';

-- =============================================================================
-- obter_formulario_publico :: agora inclui `projeto` e `prefill` quando o
-- link está amarrado a um projeto.
-- =============================================================================
create or replace function public.obter_formulario_publico(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_link   record;
  v_versao record;
  v_form   record;
begin
  select * into v_link
    from public.links_publicos l
   where l.token = p_token;

  if not found then
    raise exception 'Link inválido.' using errcode = 'no_data_found';
  end if;
  if not v_link.ativo then
    raise exception 'Este link foi revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select * into v_form from public.forms f where f.id = v_link.form_id and f.ativo;
  if not found then
    raise exception 'Formulário indisponível.' using errcode = 'no_data_found';
  end if;

  select * into v_versao
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found or v_versao.schema_snapshot is null then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  return jsonb_build_object(
    'form_id',         v_form.id,
    'form_nome',       v_form.nome,
    'form_slug',       v_form.slug,
    'form_version_id', v_versao.id,
    'versao',          v_versao.versao,
    'schema',          v_versao.schema_snapshot,
    'secretaria', (
      select jsonb_build_object('id', s.id, 'nome', s.nome, 'sigla', s.sigla)
        from public.secretarias s where s.id = v_link.secretaria_id
    ),
    -- Projeto vinculado (null quando o link é de criação de projeto novo).
    'projeto', case
      when v_link.projeto_id is null then null
      else (
        select jsonb_build_object('id', p.id, 'codigo', p.codigo, 'nome', p.nome, 'fase', p.fase)
          from public.projetos p where p.id = v_link.projeto_id
      )
    end,
    -- Só há prefill quando o link está amarrado a um projeto.
    'prefill', case
      when v_link.projeto_id is null then '{}'::jsonb
      else public.prefill_informacoes_gerais(v_link.projeto_id)
    end,
    'opcoes', jsonb_build_object(
      'bairros', coalesce((
        select jsonb_agg(jsonb_build_object('valor', b.id, 'rotulo', b.nome) order by b.nome)
          from public.bairros b where b.ativo
      ), '[]'::jsonb),
      'empresas', coalesce((
        select jsonb_agg(jsonb_build_object('valor', e.id, 'rotulo', e.razao_social) order by e.razao_social)
          from public.empresas e where e.ativo
      ), '[]'::jsonb),
      'secretarias', coalesce((
        select jsonb_agg(jsonb_build_object('valor', s.id, 'rotulo', s.sigla || ' — ' || s.nome) order by s.nome)
          from public.secretarias s where s.ativo
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- =============================================================================
-- enviar_submissao_publica :: herda o projeto_id do link (atualiza, não cria).
-- Mantém a moderação: entra como 'em_analise'; ao aprovar, o trigger de
-- promoção atualiza o projeto vinculado e avança a fase.
-- =============================================================================
create or replace function public.enviar_submissao_publica(
  p_token  text,
  p_dados  jsonb,
  p_nome   text,
  p_email  text,
  p_bairro_id  uuid default null,
  p_empresa_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link      record;
  v_versao_id uuid;
  v_sub       record;
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' or p_dados = '{}'::jsonb then
    raise exception 'Nenhuma resposta enviada.' using errcode = 'check_violation';
  end if;

  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe o nome de quem preencheu.' using errcode = 'check_violation';
  end if;

  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.' using errcode = 'check_violation';
  end if;

  select * into v_link
    from public.links_publicos l
   where l.token = p_token
   for update;

  if not found or not v_link.ativo then
    raise exception 'Link inválido ou revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select fv.id into v_versao_id
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  insert into public.submissions (
    form_id, form_version_id, link_publico_id, projeto_id, status, dados,
    secretaria_id, bairro_id, empresa_id,
    preenchido_por_nome, preenchido_por_email, submitted_at
  ) values (
    v_link.form_id, v_versao_id, v_link.id, v_link.projeto_id, 'em_analise', p_dados,
    v_link.secretaria_id, p_bairro_id, p_empresa_id,
    btrim(p_nome), lower(btrim(p_email)), now()
  )
  returning * into v_sub;

  update public.links_publicos set usos = usos + 1 where id = v_link.id;

  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (null, lower(btrim(p_email)), 'criacao', 'submissions', v_sub.id,
     format('Envio por link público (protocolo %s).', v_sub.protocolo),
     public.request_ip(), public.request_user_agent(),
     jsonb_build_object('link_publico_id', v_link.id, 'projeto_id', v_link.projeto_id,
                        'token_sufixo', right(p_token, 6)));

  return jsonb_build_object('protocolo', v_sub.protocolo, 'submission_id', v_sub.id);
end;
$$;

grant execute on function public.prefill_informacoes_gerais(uuid) to authenticated;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260104000000_envio_publico_sem_identificacao.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 18 :: Envio público sem identificação de quem preenche
--
-- O formulário público deixou de coletar "Quem está preenchendo" (nome/e-mail).
-- A submissão continua vinculada à SECRETARIA (pelo token do link); apenas a
-- identificação individual passa a ser opcional.
--
-- A assinatura da função é mantida (p_nome/p_email seguem existindo); só a
-- validação é relaxada — vazio é aceito e gravado como NULL.
-- =============================================================================
create or replace function public.enviar_submissao_publica(
  p_token  text,
  p_dados  jsonb,
  p_nome   text,
  p_email  text,
  p_bairro_id  uuid default null,
  p_empresa_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link      record;
  v_versao_id uuid;
  v_sub       record;
  v_nome      text := nullif(btrim(coalesce(p_nome, '')), '');
  v_email     text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' or p_dados = '{}'::jsonb then
    raise exception 'Nenhuma resposta enviada.' using errcode = 'check_violation';
  end if;

  -- Nome e e-mail são OPCIONAIS. Se um e-mail vier, precisa ter formato válido.
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.' using errcode = 'check_violation';
  end if;

  select * into v_link
    from public.links_publicos l
   where l.token = p_token
   for update;

  if not found or not v_link.ativo then
    raise exception 'Link inválido ou revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select fv.id into v_versao_id
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  insert into public.submissions (
    form_id, form_version_id, link_publico_id, projeto_id, status, dados,
    secretaria_id, bairro_id, empresa_id,
    preenchido_por_nome, preenchido_por_email, submitted_at
  ) values (
    v_link.form_id, v_versao_id, v_link.id, v_link.projeto_id, 'em_analise', p_dados,
    v_link.secretaria_id, p_bairro_id, p_empresa_id,
    v_nome, v_email, now()
  )
  returning * into v_sub;

  update public.links_publicos set usos = usos + 1 where id = v_link.id;

  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (null, v_email, 'criacao', 'submissions', v_sub.id,
     format('Envio por link público (protocolo %s).', v_sub.protocolo),
     public.request_ip(), public.request_user_agent(),
     jsonb_build_object('link_publico_id', v_link.id, 'projeto_id', v_link.projeto_id,
                        'token_sufixo', right(p_token, 6)));

  return jsonb_build_object('protocolo', v_sub.protocolo, 'submission_id', v_sub.id);
end;
$$;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260105000000_coletas.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: 19 :: Coletas (janela de preenchimento por data)
--
-- Uma "coleta" abre um formulário para preenchimento durante um período global
-- (ex.: "Atualização de Julho/2026", de 01 a 31/07). Enquanto a coleta está
-- aberta, as secretarias veem o formulário disponível e preenchem no sistema.
-- Fora do período, fica bloqueado.
-- =============================================================================

create table if not exists public.coletas (
  id         uuid primary key default gen_random_uuid(),
  form_id    uuid not null references public.forms (id) on delete cascade,
  nome       text not null,
  abre_em    date not null,
  fecha_em   date not null,
  ativo      boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint coletas_periodo_ok check (fecha_em >= abre_em)
);

create index if not exists coletas_form_idx on public.coletas (form_id);
create index if not exists coletas_janela_idx on public.coletas (abre_em, fecha_em) where ativo;

comment on table public.coletas is
  'Janela de preenchimento de um formulário por período (data de abertura e fechamento).';

drop trigger if exists coletas_set_updated_at on public.coletas;
create trigger coletas_set_updated_at
  before update on public.coletas
  for each row execute function public.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- Uma coleta está aberta hoje?  ativo e current_date dentro do período.
-- -----------------------------------------------------------------------------
create or replace function public.coleta_aberta(p_form_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.coletas c
     where c.form_id = p_form_id
       and c.ativo
       and current_date between c.abre_em and c.fecha_em
  );
$$;

-- Coletas abertas agora, com dias restantes — alimenta a home da secretaria.
create or replace view public.vw_coletas_abertas
with (security_invoker = true) as
select
  c.id,
  c.form_id,
  c.nome,
  c.abre_em,
  c.fecha_em,
  (c.fecha_em - current_date) as dias_restantes,
  f.nome  as form_nome,
  f.slug  as form_slug,
  f.fase_alvo
from public.coletas c
join public.forms f on f.id = c.form_id and f.ativo
where c.ativo
  and current_date between c.abre_em and c.fecha_em;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.coletas enable row level security;

-- Qualquer usuário ativo enxerga as coletas (para saber o que está aberto).
drop policy if exists coletas_select on public.coletas;
create policy coletas_select on public.coletas
  for select to authenticated using (public.is_ativo());

-- Só admin gerencia.
drop policy if exists coletas_admin on public.coletas;
create policy coletas_admin on public.coletas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.vw_coletas_abertas to authenticated;
grant execute on function public.coleta_aberta(uuid) to authenticated;

-- Permissão nomeada (concedida ao admin no seed).
insert into public.permissoes (chave, modulo, descricao)
values ('coletas.gerenciar', 'coletas', 'Abrir e fechar coletas de preenchimento')
on conflict (chave) do nothing;

insert into public.role_permissoes (role, permissao_id)
select 'admin', id from public.permissoes where chave = 'coletas.gerenciar'
on conflict do nothing;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260106000000_situacao_projeto.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: situação do projeto (concluído / paralisado / cancelado)
--
-- Função SECURITY DEFINER: ignora o RLS (que só deixa o admin alterar projetos)
-- mas impõe a permissão dentro dela — admin, OU usuário ativo da MESMA secretaria
-- do projeto. Muda a fase e grava um evento na timeline com data e motivo.
-- =============================================================================

create or replace function public.mudar_situacao_projeto(
  p_projeto_id uuid,
  p_situacao   public.projeto_fase,
  p_data       date,
  p_motivo     text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_secretaria uuid;
  v_nome       text;
  v_titulo     text;
begin
  if p_situacao not in ('concluido', 'paralisado', 'cancelado') then
    raise exception 'Situação inválida.' using errcode = 'check_violation';
  end if;

  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo.' using errcode = 'check_violation';
  end if;

  select secretaria_id, nome into v_secretaria, v_nome
    from public.projetos where id = p_projeto_id;

  if not found then
    raise exception 'Projeto não encontrado.' using errcode = 'no_data_found';
  end if;

  -- Permissão: admin, ou usuário ativo vinculado à secretaria do projeto.
  if not (
    public.is_admin()
    or (public.is_ativo() and v_secretaria is not null and v_secretaria = public.current_secretaria())
  ) then
    raise exception 'Você não tem permissão para alterar a situação deste projeto.'
      using errcode = 'insufficient_privilege';
  end if;

  v_titulo := case p_situacao
    when 'concluido'  then 'Projeto concluído'
    when 'paralisado' then 'Projeto paralisado'
    when 'cancelado'  then 'Projeto cancelado'
  end;

  update public.projetos set fase = p_situacao where id = p_projeto_id;

  insert into public.projeto_eventos (projeto_id, tipo, titulo, descricao, usuario_id, ocorrido_em, metadata)
  values (
    p_projeto_id, 'situacao', v_titulo, btrim(p_motivo), auth.uid(),
    (p_data::timestamp + interval '12 hours'),
    jsonb_build_object('situacao', p_situacao, 'data', p_data)
  );
end;
$$;

comment on function public.mudar_situacao_projeto is
  'Concluir/paralisar/cancelar um projeto (admin ou secretaria do projeto). Registra evento na timeline.';

grant execute on function public.mudar_situacao_projeto(uuid, public.projeto_fase, date, text) to authenticated;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- MIGRATION: 20260107000000_auth_local.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ============================================================================
-- Auth local (pós-Supabase): sessões e tokens de redefinição de senha.
--
-- O schema `auth` e a tabela `auth.users` são criados pelo bootstrap
-- (docker/initdb/01-shim.sql em produção; scripts/dev/supabase-shim.sql nos
-- testes). auth.uid() continua lendo o GUC `request.jwt.claim.sub`, que a
-- aplicação injeta com SET LOCAL a cada transação — o RLS permanece intacto.
-- ============================================================================

-- Sessões ativas. O cookie carrega um token HMAC com (sub, sid, exp); a linha
-- aqui é o que permite REVOGAR: logout, troca de senha e bloqueio apagam a
-- linha e a sessão morre mesmo com o cookie ainda válido criptograficamente.
create table if not exists auth.sessions (
  id         uuid primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  criada_em  timestamptz not null default now(),
  expira_em  timestamptz not null
);

create index if not exists sessions_user_id_idx on auth.sessions (user_id);
create index if not exists sessions_expira_em_idx on auth.sessions (expira_em);

-- Tokens de redefinição de senha. Guardamos apenas o hash SHA-256: um dump do
-- banco não permite usar os tokens que ainda circulam por e-mail.
create table if not exists auth.reset_tokens (
  token_hash text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  criado_em  timestamptz not null default now(),
  expira_em  timestamptz not null,
  usado_em   timestamptz
);

create index if not exists reset_tokens_user_id_idx on auth.reset_tokens (user_id);

-- Só a service_role (camada de auth da aplicação) toca essas tabelas.
-- anon/authenticated não têm nenhum privilégio no schema auth.
grant usage on schema auth to service_role;
grant select, insert, update, delete on auth.users        to service_role;
grant select, insert, update, delete on auth.sessions     to service_role;
grant select, insert, update, delete on auth.reset_tokens to service_role;


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SEED (por último: depende das tabelas acima)
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- =============================================================================
-- SMGO :: SEED
-- Executado por `supabase db reset`. Idempotente (on conflict do nothing).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
insert into public.permissoes (chave, modulo, descricao) values
  ('dashboard.visualizar',   'dashboard',    'Visualizar o dashboard administrativo'),
  ('usuarios.visualizar',    'usuarios',     'Listar usuários'),
  ('usuarios.criar',         'usuarios',     'Criar usuários'),
  ('usuarios.editar',        'usuarios',     'Editar usuários'),
  ('usuarios.bloquear',      'usuarios',     'Bloquear e desbloquear usuários'),
  ('usuarios.redefinir_senha','usuarios',    'Enviar redefinição de senha'),
  ('secretarias.gerenciar',  'secretarias',  'Cadastrar e editar secretarias'),
  ('empresas.gerenciar',     'empresas',     'Cadastrar e editar empresas'),
  ('departamentos.gerenciar','departamentos','Cadastrar e editar departamentos'),
  ('formularios.visualizar', 'formularios',  'Visualizar formulários e versões'),
  ('formularios.criar',      'formularios',  'Criar formulários'),
  ('formularios.editar',     'formularios',  'Editar rascunhos de formulários'),
  ('formularios.publicar',   'formularios',  'Publicar nova versão de formulário'),
  ('formularios.responder',  'formularios',  'Preencher e enviar formulários'),
  ('projetos.visualizar',    'projetos',     'Visualizar projetos'),
  ('projetos.editar',        'projetos',     'Editar projetos'),
  ('projetos.comentar',      'projetos',     'Comentar em projetos'),
  ('submissoes.visualizar',  'submissoes',   'Visualizar todas as submissões'),
  ('submissoes.avaliar',     'submissoes',   'Aprovar ou devolver submissões'),
  ('arquivos.upload',        'arquivos',     'Anexar arquivos'),
  ('arquivos.download',      'arquivos',     'Baixar arquivos'),
  ('relatorios.exportar',    'relatorios',   'Exportar relatórios (PDF, Excel, CSV)'),
  ('logs.visualizar',        'logs',         'Visualizar histórico e auditoria'),
  ('configuracoes.gerenciar','configuracoes','Alterar configurações do sistema')
on conflict (chave) do nothing;

-- Administrador: tudo.
insert into public.role_permissoes (role, permissao_id)
select 'admin', id from public.permissoes
on conflict do nothing;

-- Usuário comum: apenas responder formulários e anexar/baixar os próprios arquivos.
insert into public.role_permissoes (role, permissao_id)
select 'usuario', id from public.permissoes
where chave in ('formularios.responder', 'arquivos.upload', 'arquivos.download')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Configurações
-- -----------------------------------------------------------------------------
insert into public.configuracoes (chave, valor, descricao, categoria) values
  ('sistema.nome',                     '"SMGO"'::jsonb,                 'Nome exibido no sistema', 'geral'),
  ('sistema.orgao',                    '"Secretaria Municipal de Grandes Obras"'::jsonb, 'Órgão responsável', 'geral'),
  ('projetos.dias_sem_atualizacao',    '30'::jsonb,                     'Dias sem atualização para alerta', 'projetos'),
  ('projetos.dias_alerta_atraso',      '15'::jsonb,                     'Dias de atraso que disparam alerta', 'projetos'),
  ('uploads.tamanho_maximo_mb',        '25'::jsonb,                     'Tamanho máximo por arquivo (MB)', 'uploads'),
  ('mapa.centro',                      '{"lat": -22.9068, "lng": -43.1729}'::jsonb, 'Centro padrão do mapa', 'mapa'),
  ('mapa.zoom',                        '11'::jsonb,                     'Zoom padrão do mapa', 'mapa')
on conflict (chave) do nothing;

-- -----------------------------------------------------------------------------
-- Secretarias
-- -----------------------------------------------------------------------------
insert into public.secretarias (nome, sigla, descricao) values
  ('Secretaria Municipal de Grandes Obras',            'SMGO',  'Coordenação e execução das grandes obras municipais'),
  ('Secretaria Municipal de Infraestrutura',           'SMI',   'Infraestrutura urbana e pavimentação'),
  ('Secretaria Municipal de Saúde',                    'SMS',   'Unidades de saúde e equipamentos'),
  ('Secretaria Municipal de Educação',                 'SME',   'Escolas e creches'),
  ('Secretaria Municipal de Mobilidade Urbana',        'SMMU',  'Transporte e mobilidade'),
  ('Secretaria Municipal de Meio Ambiente',            'SMMA',  'Parques, praças e drenagem'),
  ('Secretaria Municipal de Assistência Social',       'SMAS',  'Equipamentos de assistência social'),
  ('Secretaria Municipal de Esporte e Lazer',          'SMEL',  'Quadras, ginásios e centros esportivos'),
  ('Secretaria Municipal de Cultura',                  'SMC',   'Equipamentos culturais'),
  ('Secretaria Municipal de Segurança',                'SMSEG', 'Equipamentos de segurança pública')
on conflict (nome) do nothing;

-- -----------------------------------------------------------------------------
-- Departamentos
-- -----------------------------------------------------------------------------
insert into public.departamentos (secretaria_id, nome, sigla)
select s.id, d.nome, d.sigla
from public.secretarias s
cross join (values
  ('Departamento de Projetos',    'DPROJ'),
  ('Departamento de Licitações',  'DLIC'),
  ('Departamento de Obras',       'DOBR'),
  ('Departamento de Fiscalização','DFIS')
) as d(nome, sigla)
where s.sigla = 'SMGO'
on conflict (secretaria_id, nome) do nothing;

-- -----------------------------------------------------------------------------
-- Bairros de Maricá (agrupados por distrito na coluna `regiao`).
-- Remove os bairros do Rio semeados anteriormente — as referências viram NULL
-- pela FK `on delete set null`. Só apaga os nomes conhecidos do seed antigo,
-- preservando bairros cadastrados manualmente.
-- -----------------------------------------------------------------------------
delete from public.bairros where nome in (
  'Copacabana', 'Ipanema', 'Botafogo', 'Tijuca', 'Méier', 'Madureira', 'Bangu',
  'Campo Grande', 'Santa Cruz', 'Barra da Tijuca', 'Jacarepaguá', 'São Cristóvão',
  'Penha', 'Ilha do Governador'
);

insert into public.bairros (nome, regiao) values
  -- 1º Distrito — Sede
  ('Araçatiba',                '1º Distrito - Sede'),
  ('Barra de Maricá',          '1º Distrito - Sede'),
  ('Camburi',                  '1º Distrito - Sede'),
  ('Caxito',                   '1º Distrito - Sede'),
  ('Centro',                   '1º Distrito - Sede'),
  ('Condado de Maricá',        '1º Distrito - Sede'),
  ('Flamengo',                 '1º Distrito - Sede'),
  ('Itapeba',                  '1º Distrito - Sede'),
  ('Jacaroá',                  '1º Distrito - Sede'),
  ('Lagarto',                  '1º Distrito - Sede'),
  ('Marquês de Maricá',        '1º Distrito - Sede'),
  ('Mumbuca',                  '1º Distrito - Sede'),
  ('Parque Nanci',             '1º Distrito - Sede'),
  ('Pilar',                    '1º Distrito - Sede'),
  ('Pindobas',                 '1º Distrito - Sede'),
  ('Ponta Grossa',             '1º Distrito - Sede'),
  ('Restinga de Maricá',       '1º Distrito - Sede'),
  ('Retiro',                   '1º Distrito - Sede'),
  ('São José do Imbassaí',     '1º Distrito - Sede'),
  ('Silvado',                  '1º Distrito - Sede'),
  ('Ubatiba',                  '1º Distrito - Sede'),
  ('Zacarias',                 '1º Distrito - Sede'),
  -- 2º Distrito — Ponta Negra
  ('Balneário Bambuí',         '2º Distrito - Ponta Negra'),
  ('Bananal',                  '2º Distrito - Ponta Negra'),
  ('Caju',                     '2º Distrito - Ponta Negra'),
  ('Cordeirinho',              '2º Distrito - Ponta Negra'),
  ('Espraiado',                '2º Distrito - Ponta Negra'),
  ('Guaratiba',                '2º Distrito - Ponta Negra'),
  ('Jaconé',                   '2º Distrito - Ponta Negra'),
  ('Jardim Interlagos',        '2º Distrito - Ponta Negra'),
  ('Manoel Ribeiro',           '2º Distrito - Ponta Negra'),
  ('Pindobal',                 '2º Distrito - Ponta Negra'),
  ('Ponta Negra',              '2º Distrito - Ponta Negra'),
  ('Vale da Figueira',         '2º Distrito - Ponta Negra'),
  -- 3º Distrito — Inoã
  ('Calaboca',                 '3º Distrito - Inoã'),
  ('Cassorotiba',              '3º Distrito - Inoã'),
  ('Chácaras de Inoã',         '3º Distrito - Inoã'),
  ('Inoã',                     '3º Distrito - Inoã'),
  ('Santa Paula',              '3º Distrito - Inoã'),
  ('Spar',                     '3º Distrito - Inoã'),
  -- 4º Distrito — Itaipuaçu
  ('Barroco',                  '4º Distrito - Itaipuaçu'),
  ('Cajueiros',                '4º Distrito - Itaipuaçu'),
  ('Itaocaia Valley',          '4º Distrito - Itaipuaçu'),
  ('Jardim Atlântico Central', '4º Distrito - Itaipuaçu'),
  ('Jardim Atlântico Leste',   '4º Distrito - Itaipuaçu'),
  ('Jardim Atlântico Oeste',   '4º Distrito - Itaipuaçu'),
  ('Morada das Águias',        '4º Distrito - Itaipuaçu'),
  ('Praia de Itaipuaçu',       '4º Distrito - Itaipuaçu'),
  ('Recanto de Itaipuaçu',     '4º Distrito - Itaipuaçu'),
  ('Rincão Mimoso',            '4º Distrito - Itaipuaçu')
on conflict (nome) do update set regiao = excluded.regiao, ativo = true;

-- -----------------------------------------------------------------------------
-- Empresas (CNPJs com dígito verificador válido)
-- -----------------------------------------------------------------------------
insert into public.empresas (razao_social, nome_fantasia, cnpj, email) values
  ('Construtora Alfa Engenharia Ltda',   'Alfa Engenharia', '19131243000197', 'contato@alfaeng.com.br'),
  ('Beta Infraestrutura e Obras S.A.',   'Beta Obras',      '27865757000102', 'contato@betaobras.com.br'),
  ('Gama Construções e Serviços Ltda',   'Gama Construções','34028316000103', 'contato@gamaconstrucoes.com.br'),
  ('Delta Engenharia Urbana Ltda',       'Delta Urbana',    '33000167000101', 'contato@deltaurbana.com.br'),
  ('Ômega Empreendimentos Ltda',         'Ômega',           '60746948000112', 'contato@omegaemp.com.br')
on conflict (cnpj) do nothing;
