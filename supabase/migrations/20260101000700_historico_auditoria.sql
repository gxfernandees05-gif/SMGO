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
