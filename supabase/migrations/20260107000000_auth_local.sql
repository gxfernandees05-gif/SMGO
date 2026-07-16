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
