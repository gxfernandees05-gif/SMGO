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