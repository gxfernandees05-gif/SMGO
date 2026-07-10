-- =============================================================================
-- SMGO :: RESET  ***  DESTRUTIVO  ***
--
-- (Só caracteres Latin-1 neste arquivo: um emoji quebra a execução se o banco
--  não estiver em UTF-8.)
--
-- Apaga TODO o schema `public` (tabelas, dados, tipos, funções, triggers) e as
-- policies do bucket `anexos`.
--
-- Use apenas para recomeçar do zero num projeto de desenvolvimento, quando uma
-- aplicação parcial das migrations deixou o banco inconsistente
-- (ex.: `42P07: relation "secretarias" already exists`).
--
-- NUNCA rode isto em produção com dados reais.
--
-- Depois deste arquivo, rode `supabase/bundle.sql` uma única vez.
-- =============================================================================

begin;

-- O trigger vive em auth.users, fora do schema public — o `drop schema` não o
-- alcança, e ele ficaria apontando para uma função inexistente.
drop trigger if exists on_auth_user_created on auth.users;

-- As policies vivem em storage.objects, também fora do public, e referenciam
-- funções que serão apagadas logo abaixo.
drop policy if exists anexos_select on storage.objects;
drop policy if exists anexos_insert on storage.objects;
drop policy if exists anexos_delete on storage.objects;
drop policy if exists anexos_update on storage.objects;

-- ATENÇÃO: o bucket `anexos` e seus objetos NÃO são removidos aqui.
--
-- O Supabase instala um trigger `storage.protect_delete()` que rejeita DELETE
-- direto em storage.buckets e storage.objects:
--
--   42501: Direct deletion from storage tables is not allowed.
--          Use the Storage API instead.
--
-- Isso é proposital: apagar a linha do bucket deixaria os arquivos órfãos no
-- object storage. E não há problema em mantê-lo: a migration `…001100_storage`
-- insere o bucket com `on conflict (id) do nothing`, então reaplicá-la é seguro.
--
-- Para realmente esvaziar o bucket, use o Dashboard (Storage -> anexos ->
-- selecionar -> Delete) ou a Storage API. Nunca SQL.

-- Leva junto tabelas, views, enums, funções, triggers e sequências do public.
drop schema if exists public cascade;
create schema public;

-- Restaura o que o Supabase configura por padrão num projeto novo.
grant usage on schema public to anon, authenticated, service_role;
grant all   on schema public to postgres;

alter default privileges in schema public
  grant all on tables    to postgres, anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to postgres, anon, authenticated, service_role;

commit;
