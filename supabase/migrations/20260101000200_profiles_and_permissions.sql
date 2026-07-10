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
