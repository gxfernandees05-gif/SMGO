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
