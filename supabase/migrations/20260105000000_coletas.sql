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
