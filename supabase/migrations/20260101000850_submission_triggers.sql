-- =============================================================================
-- SMGO :: 08.5 :: Triggers de submissão
--   1. projeção de `dados` em submission_answers
--   2. cálculo do percentual de preenchimento
--   3. promoção dos valores para o projeto (no envio)
--   4. notificações
-- =============================================================================

-- Um valor conta como "preenchido"? String vazia e array vazio não contam.
create or replace function public.valor_preenchido(v jsonb)
returns boolean
language sql
immutable
as $$
  select case
    when v is null or jsonb_typeof(v) = 'null' then false
    when jsonb_typeof(v) = 'string' then btrim(v #>> '{}') <> ''
    when jsonb_typeof(v) = 'array'  then jsonb_array_length(v) > 0
    when jsonb_typeof(v) = 'object' then v <> '{}'::jsonb
    else true
  end;
$$;

-- -----------------------------------------------------------------------------
-- 1 + 2 :: projeção tipada e percentual de preenchimento
-- -----------------------------------------------------------------------------
create or replace function public.tg_sync_submission_answers()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  total_obrigatorios int;
  preenchidos        int;
  pct                numeric(5, 2);
begin
  -- Reprojeta do zero: mais simples e barato do que reconciliar diffs, e o
  -- volume de campos por submissão é pequeno (dezenas).
  delete from public.submission_answers where submission_id = new.id;

  insert into public.submission_answers (
    submission_id, form_field_id, chave, tipo,
    valor_texto, valor_numero, valor_data, valor_bool, valor_json
  )
  select
    new.id,
    ff.id,
    ff.chave,
    ff.tipo,
    case
      when ff.tipo in ('texto','texto_longo','email','telefone','cnpj','url','select','radio')
        then nullif(btrim(new.dados #>> array[ff.chave]), '')
      else null
    end,
    case
      when ff.tipo in ('inteiro','decimal','moeda','percentual')
        then public.try_numeric(new.dados #>> array[ff.chave])
      else null
    end,
    case
      when ff.tipo = 'data' then public.try_date(new.dados #>> array[ff.chave])
      else null
    end,
    case
      when ff.tipo = 'booleano' then public.try_bool(new.dados #>> array[ff.chave])
      else null
    end,
    case
      when ff.tipo in ('checkbox','coordenadas','arquivo') then new.dados -> ff.chave
      else null
    end
  from public.form_fields ff
  where ff.form_version_id = new.form_version_id
    and new.dados ? ff.chave
    and public.valor_preenchido(new.dados -> ff.chave);

  -- Percentual sobre os campos OBRIGATÓRIOS da versão; se não houver nenhum,
  -- mede sobre todos os campos.
  select
    count(*) filter (where ff.obrigatorio),
    count(*) filter (where ff.obrigatorio and public.valor_preenchido(new.dados -> ff.chave))
    into total_obrigatorios, preenchidos
  from public.form_fields ff
  where ff.form_version_id = new.form_version_id;

  if total_obrigatorios = 0 then
    select
      count(*),
      count(*) filter (where public.valor_preenchido(new.dados -> ff.chave))
      into total_obrigatorios, preenchidos
    from public.form_fields ff
    where ff.form_version_id = new.form_version_id;
  end if;

  pct := case
    when total_obrigatorios = 0 then 0
    else round((preenchidos::numeric / total_obrigatorios) * 100, 2)
  end;

  if new.percentual_preenchimento is distinct from pct then
    update public.submissions
       set percentual_preenchimento = pct
     where id = new.id;
  end if;

  return new;
end;
$$;

-- AFTER: `new.id` precisa existir para a FK de submission_answers.
drop trigger if exists submissions_sync_answers on public.submissions;
create trigger submissions_sync_answers
  after insert or update of dados on public.submissions
  for each row execute function public.tg_sync_submission_answers();

-- -----------------------------------------------------------------------------
-- 3 :: promoção dos valores da submissão para o projeto
--
-- Sem SQL dinâmico: as colunas alvo são um conjunto fechado (ver a constraint
-- form_fields_mapeia_projeto_ok). `patch` é um jsonb {coluna: valor} e o
-- UPDATE abaixo lê cada coluna explicitamente, preservando o valor atual
-- quando a chave não vier na submissão.
-- -----------------------------------------------------------------------------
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
  -- Só promove quando a submissão está efetivamente enviada.
  if new.status = 'rascunho' then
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
      -- {"lat": -22.9, "lng": -43.2}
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

  -- Primeira submissão enviada cria o projeto.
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

    -- A fase avança conforme o formulário respondido, nunca retrocede
    -- para projetos já concluídos.
    fase = case
      when p.fase = 'concluido' then p.fase
      else coalesce(v_fase, p.fase)
    end,

    secretaria_id = coalesce(new.secretaria_id, p.secretaria_id),
    empresa_id    = coalesce(new.empresa_id,    p.empresa_id),
    bairro_id     = coalesce(new.bairro_id,     p.bairro_id),

    ultima_atualizacao = now()
  where p.id = v_projeto_id;

  -- Timeline
  insert into public.projeto_eventos (projeto_id, tipo, titulo, descricao, usuario_id, metadata)
  select
    v_projeto_id,
    'submissao',
    format('Formulário "%s" enviado', f.nome),
    'Protocolo ' || new.protocolo,
    new.created_by,
    jsonb_build_object('submission_id', new.id, 'protocolo', new.protocolo)
  from public.forms f where f.id = new.form_id;

  return new;
end;
$$;

drop trigger if exists submissions_promover_projeto on public.submissions;
create trigger submissions_promover_projeto
  after insert or update of status, dados on public.submissions
  for each row
  when (new.status <> 'rascunho')
  execute function public.tg_promover_para_projeto();

-- -----------------------------------------------------------------------------
-- 4 :: notificações
-- -----------------------------------------------------------------------------
create or replace function public.tg_notificar_submissao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Dispara só na transição rascunho -> enviado.
  if tg_op = 'UPDATE' and old.status = new.status then
    return new;
  end if;

  if new.status <> 'enviado' then
    return new;
  end if;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
  select
    null,  -- broadcast para administradores
    'formulario_enviado',
    'Novo formulário enviado',
    format('%s enviou "%s" (protocolo %s).',
           coalesce(nullif(pr.nome_completo, ''), pr.email), f.nome, new.protocolo),
    'submissions',
    new.id,
    '/admin/submissoes/' || new.id
  from public.forms f
  cross join public.profiles pr
  where f.id = new.form_id
    and pr.id = new.created_by;

  return new;
end;
$$;

drop trigger if exists submissions_notificar on public.submissions;
create trigger submissions_notificar
  after insert or update of status on public.submissions
  for each row execute function public.tg_notificar_submissao();

-- Risco alto detectado ao consolidar o projeto.
create or replace function public.tg_notificar_risco_alto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.risco = 'alto' and (tg_op = 'INSERT' or old.risco is distinct from 'alto') then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
    values (
      null,
      'risco_alto',
      'Projeto com risco alto',
      format('O projeto %s (%s) foi classificado como risco alto.', new.nome, new.codigo),
      'projetos',
      new.id,
      '/admin/projetos/' || new.id
    );
  end if;

  return new;
end;
$$;

drop trigger if exists projetos_notificar_risco on public.projetos;
create trigger projetos_notificar_risco
  after insert or update of risco on public.projetos
  for each row execute function public.tg_notificar_risco_alto();
