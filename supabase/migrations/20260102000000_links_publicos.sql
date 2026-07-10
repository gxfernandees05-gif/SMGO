-- =============================================================================
-- SMGO :: 16 :: Links públicos por secretaria
--
-- Permite que uma secretaria preencha um formulário SEM login, através de uma
-- URL com token: /f/{token}
--
-- Princípio de segurança: o papel `anon` NÃO recebe acesso a nenhuma tabela.
-- Toda a interação acontece por duas funções SECURITY DEFINER que validam o
-- token antes de qualquer leitura ou escrita. Se o token for inválido,
-- revogado, expirado ou esgotado, a função levanta exceção — não há caminho
-- alternativo para chegar aos dados.
--
-- Submissões anônimas entram como 'em_analise' e NÃO criam projeto. Só depois
-- que um administrador aprova (-> 'aprovado') elas alimentam o dashboard.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- links_publicos
-- -----------------------------------------------------------------------------
create table if not exists public.links_publicos (
  id            uuid primary key default gen_random_uuid(),
  -- 32 caracteres hex = 128 bits. Não é adivinhável por força bruta.
  token         text not null default encode(extensions.gen_random_bytes(16), 'hex'),

  form_id       uuid not null references public.forms       (id) on delete cascade,
  secretaria_id uuid not null references public.secretarias (id) on delete restrict,

  descricao     text,
  ativo         boolean not null default true,
  expira_em     timestamptz,
  -- NULL = ilimitado.
  max_usos      int,
  usos          int not null default 0,

  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint links_publicos_token_unico unique (token),
  constraint links_publicos_token_fmt   check (token ~ '^[a-f0-9]{32}$'),
  constraint links_publicos_max_usos_pos check (max_usos is null or max_usos > 0),
  constraint links_publicos_usos_nao_neg check (usos >= 0)
);

create index if not exists links_publicos_form_idx       on public.links_publicos (form_id);
create index if not exists links_publicos_secretaria_idx on public.links_publicos (secretaria_id);
create index if not exists links_publicos_ativo_idx      on public.links_publicos (ativo) where ativo;

comment on table public.links_publicos is
  'URL tokenizada que permite preencher um formulário sem login, em nome de uma secretaria.';
comment on column public.links_publicos.usos is
  'Incrementado a cada envio bem-sucedido. Comparado com max_usos.';

drop trigger if exists links_publicos_set_updated_at on public.links_publicos;
create trigger links_publicos_set_updated_at
  before update on public.links_publicos
  for each row execute function public.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- submissions :: passa a aceitar autoria anônima
-- -----------------------------------------------------------------------------
alter table public.submissions
  alter column created_by drop not null;

alter table public.submissions
  add column if not exists link_publico_id uuid references public.links_publicos (id) on delete set null,
  -- Identificação declarada por quem preencheu. NÃO é verificada: serve para
  -- contato e rastreio, jamais para autorização.
  add column if not exists preenchido_por_nome  text,
  add column if not exists preenchido_por_email text;

create index if not exists submissions_link_publico_idx on public.submissions (link_publico_id);

do $$ begin
  alter table public.submissions
    add constraint submissions_autoria_exclusiva check (
      (created_by is not null and link_publico_id is null) or
      (created_by is null and link_publico_id is not null)
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  -- Uma submissão anônima nunca é rascunho: não há a quem devolver o rascunho.
  alter table public.submissions
    add constraint submissions_anonima_nao_rascunho check (
      link_publico_id is null or status <> 'rascunho'
    );
exception when duplicate_object then null;
end $$;

comment on column public.submissions.link_publico_id is
  'Preenchido quando a submissão veio de um link público. Exclui created_by.';
comment on column public.submissions.preenchido_por_nome is
  'Auto-declarado. Não autentica ninguém.';

-- -----------------------------------------------------------------------------
-- Promoção para projeto: só o que foi conferido
--
-- Antes: qualquer status <> 'rascunho' promovia. Isso faria uma submissão
-- anônima 'em_analise' criar projeto e contaminar o dashboard antes de
-- qualquer revisão. Agora só 'enviado' (autenticado) e 'aprovado' (moderado).
-- -----------------------------------------------------------------------------
drop trigger if exists submissions_promover_projeto on public.submissions;
create trigger submissions_promover_projeto
  after insert or update of status, dados on public.submissions
  for each row
  when (new.status in ('enviado', 'aprovado'))
  execute function public.tg_promover_para_projeto();

-- Ajusta a guarda interna da função para o mesmo critério.
create or replace function public.tg_promover_para_projeto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  patch        jsonb := '{}'::jsonb;
  r            record;
  bruto        jsonb;
  v_projeto_id uuid := new.projeto_id;
  v_fase       public.projeto_fase;
  v_nome       text;
begin
  -- Só promove o que já foi conferido: envio autenticado, ou aprovação de um
  -- envio anônimo. 'em_analise' e 'devolvido' jamais chegam ao dashboard.
  if new.status not in ('enviado', 'aprovado') then
    return new;
  end if;

  for r in
    select ff.chave, ff.mapeia_projeto, ff.tipo
      from public.form_fields ff
     where ff.form_version_id = new.form_version_id
       and ff.mapeia_projeto is not null
  loop
    bruto := new.dados -> r.chave;
    continue when not public.valor_preenchido(bruto);

    if r.mapeia_projeto = 'coordenadas' then
      patch := patch
        || jsonb_build_object('latitude',  bruto -> 'lat')
        || jsonb_build_object('longitude', bruto -> 'lng');
    else
      patch := patch || jsonb_build_object(r.mapeia_projeto, bruto);
    end if;
  end loop;

  select f.fase_alvo into v_fase
    from public.forms f where f.id = new.form_id;

  v_nome := coalesce(nullif(btrim(patch ->> 'nome'), ''), 'Projeto ' || new.protocolo);

  if v_projeto_id is null then
    insert into public.projetos (nome, secretaria_id, empresa_id, bairro_id, fase, created_by)
    values (v_nome, new.secretaria_id, new.empresa_id, new.bairro_id,
            coalesce(v_fase, 'planejamento'), new.created_by)
    returning id into v_projeto_id;

    update public.submissions set projeto_id = v_projeto_id where id = new.id;
  end if;

  update public.projetos p set
    nome     = coalesce(nullif(btrim(patch ->> 'nome'), ''), p.nome),
    objetivo = coalesce(patch ->> 'objetivo', p.objetivo),
    endereco = coalesce(patch ->> 'endereco', p.endereco),

    latitude  = coalesce(public.try_numeric(patch ->> 'latitude'),  p.latitude),
    longitude = coalesce(public.try_numeric(patch ->> 'longitude'), p.longitude),

    area_tematica = coalesce(patch ->> 'area_tematica', p.area_tematica),
    estruturante  = coalesce(public.try_bool(patch ->> 'estruturante'), p.estruturante),

    prioridade = coalesce(
      (select v::public.prioridade from (select patch ->> 'prioridade' as v) t
        where t.v = any (enum_range(null::public.prioridade)::text[])),
      p.prioridade
    ),
    risco = coalesce(
      (select v::public.nivel_risco from (select patch ->> 'risco' as v) t
        where t.v = any (enum_range(null::public.nivel_risco)::text[])),
      p.risco
    ),
    situacao_cronograma = coalesce(
      (select v::public.situacao_cronograma from (select patch ->> 'situacao_cronograma' as v) t
        where t.v = any (enum_range(null::public.situacao_cronograma)::text[])),
      p.situacao_cronograma
    ),

    percentual_desenvolvimento = coalesce(public.try_numeric(patch ->> 'percentual_desenvolvimento'), p.percentual_desenvolvimento),
    percentual_fisico          = coalesce(public.try_numeric(patch ->> 'percentual_fisico'),          p.percentual_fisico),
    percentual_financeiro      = coalesce(public.try_numeric(patch ->> 'percentual_financeiro'),      p.percentual_financeiro),

    valor_estimado   = coalesce(public.try_numeric(patch ->> 'valor_estimado'),   p.valor_estimado),
    valor_orcado     = coalesce(public.try_numeric(patch ->> 'valor_orcado'),     p.valor_orcado),
    valor_contratado = coalesce(public.try_numeric(patch ->> 'valor_contratado'), p.valor_contratado),
    valor_executado  = coalesce(public.try_numeric(patch ->> 'valor_executado'),  p.valor_executado),
    valor_aditivos   = coalesce(public.try_numeric(patch ->> 'valor_aditivos'),   p.valor_aditivos),

    data_inicio             = coalesce(public.try_date(patch ->> 'data_inicio'),             p.data_inicio),
    data_prevista_conclusao = coalesce(public.try_date(patch ->> 'data_prevista_conclusao'), p.data_prevista_conclusao),
    dias_atraso             = coalesce(public.try_numeric(patch ->> 'dias_atraso')::int,     p.dias_atraso),

    fase = case
      when p.fase = 'concluido' then p.fase
      else coalesce(v_fase, p.fase)
    end,

    secretaria_id = coalesce(new.secretaria_id, p.secretaria_id),
    empresa_id    = coalesce(new.empresa_id,    p.empresa_id),
    bairro_id     = coalesce(new.bairro_id,     p.bairro_id),

    ultima_atualizacao = now()
  where p.id = v_projeto_id;

  insert into public.projeto_eventos (projeto_id, tipo, titulo, descricao, usuario_id, metadata)
  select
    v_projeto_id,
    'submissao',
    format('Formulário "%s" %s', f.nome,
           case when new.status = 'aprovado' then 'aprovado' else 'enviado' end),
    'Protocolo ' || new.protocolo,
    new.created_by,
    jsonb_build_object('submission_id', new.id, 'protocolo', new.protocolo,
                       'anonima', new.link_publico_id is not null)
  from public.forms f where f.id = new.form_id;

  return new;
end;
$$;

-- Notificação: avisar também quando algo entra na fila de moderação.
create or replace function public.tg_notificar_submissao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_autor text;
begin
  if tg_op = 'UPDATE' and old.status = new.status then
    return new;
  end if;

  if new.status not in ('enviado', 'em_analise') then
    return new;
  end if;

  if new.created_by is not null then
    select coalesce(nullif(pr.nome_completo, ''), pr.email) into v_autor
      from public.profiles pr where pr.id = new.created_by;
  else
    v_autor := coalesce(nullif(new.preenchido_por_nome, ''), 'Envio por link público');
  end if;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
  select
    null,
    'formulario_enviado',
    case when new.status = 'em_analise'
         then 'Submissão aguardando análise'
         else 'Novo formulário enviado' end,
    format('%s enviou "%s" (protocolo %s).', v_autor, f.nome, new.protocolo),
    'submissions',
    new.id,
    '/admin/submissoes'
  from public.forms f where f.id = new.form_id;

  return new;
end;
$$;

-- =============================================================================
-- Validação do token
-- =============================================================================
create or replace function public.link_publico_valido(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.links_publicos l
     where l.token = p_token
       and l.ativo
       and (l.expira_em is null or l.expira_em > now())
       and (l.max_usos is null or l.usos < l.max_usos)
  );
$$;

-- =============================================================================
-- RPC 1 :: o formulário visto por quem tem o token
--
-- Devolve o snapshot congelado da versão publicada, a secretaria dona do link
-- e as opções dos campos com `config.fonte`. O anônimo nunca lê essas tabelas
-- diretamente — por isso a lista de empresas não fica exposta na internet.
-- =============================================================================
create or replace function public.obter_formulario_publico(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_link   record;
  v_versao record;
  v_form   record;
begin
  select * into v_link
    from public.links_publicos l
   where l.token = p_token;

  if not found then
    raise exception 'Link inválido.' using errcode = 'no_data_found';
  end if;
  if not v_link.ativo then
    raise exception 'Este link foi revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select * into v_form from public.forms f where f.id = v_link.form_id and f.ativo;
  if not found then
    raise exception 'Formulário indisponível.' using errcode = 'no_data_found';
  end if;

  select * into v_versao
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found or v_versao.schema_snapshot is null then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  return jsonb_build_object(
    'form_id',         v_form.id,
    'form_nome',       v_form.nome,
    'form_slug',       v_form.slug,
    'form_version_id', v_versao.id,
    'versao',          v_versao.versao,
    'schema',          v_versao.schema_snapshot,
    'secretaria', (
      select jsonb_build_object('id', s.id, 'nome', s.nome, 'sigla', s.sigla)
        from public.secretarias s where s.id = v_link.secretaria_id
    ),
    'opcoes', jsonb_build_object(
      'bairros', coalesce((
        select jsonb_agg(jsonb_build_object('valor', b.id, 'rotulo', b.nome) order by b.nome)
          from public.bairros b where b.ativo
      ), '[]'::jsonb),
      'empresas', coalesce((
        select jsonb_agg(jsonb_build_object('valor', e.id, 'rotulo', e.razao_social) order by e.razao_social)
          from public.empresas e where e.ativo
      ), '[]'::jsonb),
      'secretarias', coalesce((
        select jsonb_agg(jsonb_build_object('valor', s.id, 'rotulo', s.sigla || ' — ' || s.nome) order by s.nome)
          from public.secretarias s where s.ativo
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- =============================================================================
-- RPC 2 :: envio anônimo
--
-- Insere com status 'em_analise'. O trigger de promoção ignora esse status,
-- então nada chega ao dashboard antes da aprovação de um administrador.
-- =============================================================================
create or replace function public.enviar_submissao_publica(
  p_token  text,
  p_dados  jsonb,
  p_nome   text,
  p_email  text,
  p_bairro_id  uuid default null,
  p_empresa_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link      record;
  v_versao_id uuid;
  v_sub       record;
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' or p_dados = '{}'::jsonb then
    raise exception 'Nenhuma resposta enviada.' using errcode = 'check_violation';
  end if;

  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe o nome de quem preencheu.' using errcode = 'check_violation';
  end if;

  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.' using errcode = 'check_violation';
  end if;

  -- FOR UPDATE serializa o incremento de `usos`: dois envios simultâneos no
  -- último uso disponível não passam os dois.
  select * into v_link
    from public.links_publicos l
   where l.token = p_token
   for update;

  if not found or not v_link.ativo then
    raise exception 'Link inválido ou revogado.' using errcode = 'no_data_found';
  end if;
  if v_link.expira_em is not null and v_link.expira_em <= now() then
    raise exception 'Este link expirou.' using errcode = 'no_data_found';
  end if;
  if v_link.max_usos is not null and v_link.usos >= v_link.max_usos then
    raise exception 'Este link atingiu o limite de envios.' using errcode = 'no_data_found';
  end if;

  select fv.id into v_versao_id
    from public.form_versions fv
   where fv.form_id = v_link.form_id and fv.status = 'publicada';

  if not found then
    raise exception 'Formulário sem versão publicada.' using errcode = 'no_data_found';
  end if;

  insert into public.submissions (
    form_id, form_version_id, link_publico_id, status, dados,
    secretaria_id, bairro_id, empresa_id,
    preenchido_por_nome, preenchido_por_email, submitted_at
  ) values (
    v_link.form_id, v_versao_id, v_link.id, 'em_analise', p_dados,
    v_link.secretaria_id, p_bairro_id, p_empresa_id,
    btrim(p_nome), lower(btrim(p_email)), now()
  )
  returning * into v_sub;

  update public.links_publicos set usos = usos + 1 where id = v_link.id;

  -- registrar_auditoria() exige auth.uid(); aqui não há usuário autenticado.
  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (null, lower(btrim(p_email)), 'criacao', 'submissions', v_sub.id,
     format('Envio por link público (protocolo %s).', v_sub.protocolo),
     public.request_ip(), public.request_user_agent(),
     jsonb_build_object('link_publico_id', v_link.id, 'token_sufixo', right(p_token, 6)));

  return jsonb_build_object('protocolo', v_sub.protocolo, 'submission_id', v_sub.id);
end;
$$;

-- =============================================================================
-- Moderação
-- =============================================================================
create or replace function public.aprovar_submissao(p_submission_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem aprovar.' using errcode = 'insufficient_privilege';
  end if;

  update public.submissions
     set status = 'aprovado'
   where id = p_submission_id
     and status in ('em_analise', 'enviado');

  if not found then
    raise exception 'Submissão não encontrada ou já processada.' using errcode = 'no_data_found';
  end if;
end;
$$;

create or replace function public.devolver_submissao(p_submission_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem devolver.' using errcode = 'insufficient_privilege';
  end if;

  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo da devolução.' using errcode = 'check_violation';
  end if;

  update public.submissions
     set status = 'devolvido', motivo_devolucao = btrim(p_motivo)
   where id = p_submission_id
     and status in ('em_analise', 'enviado');

  if not found then
    raise exception 'Submissão não encontrada ou já processada.' using errcode = 'no_data_found';
  end if;
end;
$$;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.links_publicos enable row level security;

drop policy if exists links_publicos_admin on public.links_publicos;
create policy links_publicos_admin on public.links_publicos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- O papel `anon` NÃO recebe policy alguma, em nenhuma tabela. O acesso público
-- existe somente através das funções SECURITY DEFINER abaixo.
grant execute on function public.obter_formulario_publico(text) to anon, authenticated;
grant execute on function public.enviar_submissao_publica(text, jsonb, text, text, uuid, uuid) to anon, authenticated;
grant execute on function public.link_publico_valido(text) to anon, authenticated;

grant execute on function public.aprovar_submissao(uuid)          to authenticated;
grant execute on function public.devolver_submissao(uuid, text)   to authenticated;

-- =============================================================================
-- Storage :: upload anônimo em publico/{token}/...
-- =============================================================================
drop policy if exists anexos_insert_publico on storage.objects;
create policy anexos_insert_publico on storage.objects
  for insert to anon
  with check (
    bucket_id = 'anexos'
    and (storage.foldername(name))[1] = 'publico'
    and public.link_publico_valido((storage.foldername(name))[2])
  );

comment on function public.enviar_submissao_publica is
  'Único caminho de escrita disponível ao papel anon. Valida o token e grava em em_analise.';

-- =============================================================================
-- vw_submissoes_listagem :: passa a enxergar as submissões anônimas
--
-- A versão original fazia INNER JOIN com `profiles`. Como uma submissão vinda
-- de link público tem `created_by` NULL, ela simplesmente NÃO APARECERIA na
-- fila de moderação nem nas exportações. LEFT JOIN corrige.
--
-- As colunas novas vão no FIM: `create or replace view` exige que as colunas
-- existentes mantenham nome, tipo e ordem.
-- =============================================================================
create or replace view public.vw_submissoes_listagem
with (security_invoker = true) as
select
  sub.id,
  sub.protocolo,
  sub.status,
  sub.percentual_preenchimento,
  sub.created_at,
  sub.updated_at,
  sub.submitted_at,
  sub.created_by,

  f.id   as form_id,
  f.nome as form_nome,
  f.slug as form_slug,

  fv.versao as form_versao,

  p.id     as projeto_id,
  p.codigo as projeto_codigo,
  p.nome   as projeto_nome,

  s.nome  as secretaria_nome,
  s.sigla as secretaria_sigla,

  -- Autor autenticado, ou quem se declarou no formulário público.
  coalesce(pr.nome_completo, sub.preenchido_por_nome)  as autor_nome,
  coalesce(pr.email,         sub.preenchido_por_email) as autor_email,

  sub.link_publico_id,
  (sub.link_publico_id is not null) as anonima,
  sub.motivo_devolucao
from public.submissions sub
join public.forms         f  on f.id  = sub.form_id
join public.form_versions fv on fv.id = sub.form_version_id
left join public.profiles    pr on pr.id = sub.created_by
left join public.projetos    p  on p.id  = sub.projeto_id
left join public.secretarias s  on s.id  = sub.secretaria_id;
