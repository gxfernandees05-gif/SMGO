#!/bin/sh
# Roles da aplicação. Mesmos nomes do Supabase — as policies de RLS das
# migrations os referenciam. `smgo` é o usuário de login da aplicação: membro
# dos três papéis, ele assume o adequado com SET LOCAL ROLE a cada transação
# (ver src/lib/db.ts). Roda apenas no primeiro boot (volume vazio).
set -eu

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<SQL
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create role smgo login password '$SMGO_DB_PASSWORD';
grant anon, authenticated, service_role to smgo;
grant connect on database "$POSTGRES_DB" to smgo;
SQL
