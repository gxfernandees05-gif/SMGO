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
