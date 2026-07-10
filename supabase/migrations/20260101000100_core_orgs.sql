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
