-- =============================================================================
-- SMGO :: 08 :: Funções de domínio e triggers
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Contexto da requisição (PostgREST expõe os headers via GUC)
-- -----------------------------------------------------------------------------
create or replace function public.request_ip()
returns inet
language plpgsql
stable
as $$
declare
  bruto text;
begin
  bruto := coalesce(
    current_setting('request.headers', true)::json ->> 'x-forwarded-for',
    current_setting('request.headers', true)::json ->> 'x-real-ip'
  );

  if bruto is null or bruto = '' then
    return null;
  end if;

  -- x-forwarded-for pode ser "cliente, proxy1, proxy2": o cliente é o primeiro.
  bruto := btrim(split_part(bruto, ',', 1));

  return bruto::inet;
exception
  when others then
    return null;  -- header ausente ou malformado nunca deve derrubar a escrita
end;
$$;

create or replace function public.request_user_agent()
returns text
language plpgsql
stable
as $$
begin
  return current_setting('request.headers', true)::json ->> 'user-agent';
exception
  when others then
    return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Casts tolerantes: `dados` vem de JSON e pode conter lixo do cliente.
-- Um valor inválido vira NULL na projeção em vez de abortar a submissão.
-- -----------------------------------------------------------------------------
create or replace function public.try_numeric(v text)
returns numeric
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  return v::numeric;
exception when others then
  return null;
end;
$$;

create or replace function public.try_date(v text)
returns date
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  return v::date;
exception when others then
  return null;
end;
$$;

create or replace function public.try_bool(v text)
returns boolean
language plpgsql
immutable
as $$
begin
  if v is null or btrim(v) = '' then return null; end if;
  return lower(v) in ('true', 't', 'sim', '1', 'yes');
end;
$$;

-- =============================================================================
-- HISTÓRICO :: trigger genérico, uma linha por campo alterado
-- =============================================================================
create or replace function public.tg_historico()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  dados_antigos jsonb := '{}'::jsonb;
  dados_novos   jsonb := '{}'::jsonb;
  chave         text;
  antigo        text;
  novo          text;
  ignorados     text[] := array['updated_at', 'created_at', 'ultima_atualizacao'];
  ator          uuid   := auth.uid();
  ip_req        inet   := public.request_ip();
  ua_req        text   := public.request_user_agent();
  alvo_id       uuid;
begin
  if tg_op = 'DELETE' then
    dados_antigos := to_jsonb(old);
    alvo_id := (dados_antigos ->> 'id')::uuid;

    insert into public.historico (tabela, registro_id, acao, usuario_id, ip, user_agent, valor_antigo)
    values (tg_table_name, alvo_id, 'delete', ator, ip_req, ua_req, dados_antigos::text);

    return old;
  end if;

  dados_novos := to_jsonb(new);
  alvo_id := (dados_novos ->> 'id')::uuid;

  if tg_op = 'INSERT' then
    insert into public.historico (tabela, registro_id, acao, usuario_id, ip, user_agent, valor_novo)
    values (tg_table_name, alvo_id, 'insert', ator, ip_req, ua_req, dados_novos::text);

    return new;
  end if;

  -- UPDATE: emite uma linha por coluna que de fato mudou.
  dados_antigos := to_jsonb(old);

  for chave in select jsonb_object_keys(dados_novos) loop
    continue when chave = any (ignorados);

    antigo := dados_antigos ->> chave;
    novo   := dados_novos   ->> chave;

    -- `is distinct from` trata NULL corretamente (NULL <> 'x' seria NULL).
    if antigo is distinct from novo then
      insert into public.historico
        (tabela, registro_id, acao, campo, valor_antigo, valor_novo, usuario_id, ip, user_agent)
      values
        (tg_table_name, alvo_id, 'update', chave, antigo, novo, ator, ip_req, ua_req);
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists projetos_historico on public.projetos;
create trigger projetos_historico
  after insert or update or delete on public.projetos
  for each row execute function public.tg_historico();

drop trigger if exists submissions_historico on public.submissions;
create trigger submissions_historico
  after insert or update or delete on public.submissions
  for each row execute function public.tg_historico();

drop trigger if exists profiles_historico on public.profiles;
create trigger profiles_historico
  after insert or update or delete on public.profiles
  for each row execute function public.tg_historico();

drop trigger if exists secretarias_historico on public.secretarias;
create trigger secretarias_historico
  after insert or update or delete on public.secretarias
  for each row execute function public.tg_historico();

drop trigger if exists empresas_historico on public.empresas;
create trigger empresas_historico
  after insert or update or delete on public.empresas
  for each row execute function public.tg_historico();

drop trigger if exists departamentos_historico on public.departamentos;
create trigger departamentos_historico
  after insert or update or delete on public.departamentos
  for each row execute function public.tg_historico();

drop trigger if exists form_versions_historico on public.form_versions;
create trigger form_versions_historico
  after insert or update or delete on public.form_versions
  for each row execute function public.tg_historico();

-- =============================================================================
-- IMUTABILIDADE :: uma versão publicada não pode ser alterada
-- =============================================================================
create or replace function public.tg_form_version_imutavel()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'publicada' then
    -- Arquivar é a única transição permitida a partir de 'publicada'.
    if new.status = 'arquivada' then
      return new;
    end if;

    raise exception
      'Versão % do formulário está publicada e é imutável. Crie uma nova versão.',
      old.versao
      using errcode = 'check_violation';
  end if;

  if old.status = 'arquivada' and new.status <> 'arquivada' then
    raise exception 'Versão arquivada não pode ser reaberta.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists form_versions_imutavel on public.form_versions;
create trigger form_versions_imutavel
  before update on public.form_versions
  for each row execute function public.tg_form_version_imutavel();

-- Seções, campos e opções de uma versão publicada também são congelados.
-- Nota de implementação: nada aqui pode usar uma única expressão CASE sobre
-- tg_table_name. O plpgsql prepara TODOS os ramos da expressão, então uma
-- referência a `new.form_field_id` quebraria o trigger em form_sections, que
-- não tem essa coluna. Pelo mesmo motivo, `NEW` não existe em DELETE e `OLD`
-- não existe em INSERT: os ramos abaixo são separados por TG_OP.
create or replace function public.tg_estrutura_versao_imutavel()
returns trigger
language plpgsql
as $$
declare
  versao_id     uuid;
  campo_id      uuid;
  versao_status public.form_version_status;
begin
  if tg_table_name = 'form_field_options' then
    if tg_op = 'DELETE' then
      campo_id := old.form_field_id;
    else
      campo_id := new.form_field_id;
    end if;

    select ff.form_version_id into versao_id
      from public.form_fields ff
     where ff.id = campo_id;
  else
    -- form_sections e form_fields carregam form_version_id diretamente.
    if tg_op = 'DELETE' then
      versao_id := old.form_version_id;
    else
      versao_id := new.form_version_id;
    end if;
  end if;

  select fv.status into versao_status
    from public.form_versions fv
   where fv.id = versao_id;

  -- Versão (ou campo pai) já removida em cascade: nada a proteger.
  if versao_status is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if versao_status <> 'rascunho' then
    raise exception 'A estrutura de uma versão % não pode ser alterada.', versao_status
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists form_sections_imutavel on public.form_sections;
create trigger form_sections_imutavel
  before insert or update or delete on public.form_sections
  for each row execute function public.tg_estrutura_versao_imutavel();

drop trigger if exists form_fields_imutavel on public.form_fields;
create trigger form_fields_imutavel
  before insert or update or delete on public.form_fields
  for each row execute function public.tg_estrutura_versao_imutavel();

drop trigger if exists form_field_options_imutavel on public.form_field_options;
create trigger form_field_options_imutavel
  before insert or update or delete on public.form_field_options
  for each row execute function public.tg_estrutura_versao_imutavel();

-- =============================================================================
-- PUBLICAÇÃO :: congela o snapshot e abre a próxima versão
-- =============================================================================
create or replace function public.montar_schema_snapshot(p_form_version_id uuid)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    jsonb_build_object(
      'form_version_id', p_form_version_id,
      'secoes', coalesce(
        (
          -- Ordenação numérica: `order by secao ->> 'ordem'` compararia texto,
          -- colocando a seção 10 antes da 2.
          select jsonb_agg(secao order by (secao ->> 'ordem')::int)
          from (
            select jsonb_build_object(
              'id',        fs.id,
              'ordem',     fs.ordem,
              'titulo',    fs.titulo,
              'descricao', fs.descricao,
              'campos', coalesce(
                (
                  select jsonb_agg(
                    jsonb_build_object(
                      'id',             ff.id,
                      'ordem',          ff.ordem,
                      'chave',          ff.chave,
                      'label',          ff.label,
                      'tipo',           ff.tipo,
                      'obrigatorio',    ff.obrigatorio,
                      'placeholder',    ff.placeholder,
                      'ajuda',          ff.ajuda,
                      'config',         ff.config,
                      'condicional',    ff.condicional,
                      'mapeia_projeto', ff.mapeia_projeto,
                      'largura',        ff.largura,
                      'opcoes', coalesce(
                        (
                          select jsonb_agg(
                            jsonb_build_object(
                              'valor',               fo.valor,
                              'rotulo',              fo.rotulo,
                              'permite_texto_livre', fo.permite_texto_livre
                            ) order by fo.ordem
                          )
                          from public.form_field_options fo
                          where fo.form_field_id = ff.id
                        ),
                        '[]'::jsonb
                      )
                    ) order by ff.ordem
                  )
                  from public.form_fields ff
                  where ff.form_section_id = fs.id
                ),
                '[]'::jsonb
              )
            ) as secao
            from public.form_sections fs
            where fs.form_version_id = p_form_version_id
          ) s
        ),
        '[]'::jsonb
      )
    ),
    '{}'::jsonb
  );
$$;

-- Publica o rascunho vigente e devolve o id da nova versão de rascunho criada.
-- Toda a estrutura é clonada para a nova versão, de modo que o admin continue
-- editando sem tocar no que já foi publicado.
create or replace function public.publicar_versao_formulario(
  p_form_version_id uuid,
  p_changelog       text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_form_id      uuid;
  v_versao       int;
  v_status       public.form_version_status;
  v_nova_versao  uuid;
  v_proximo_num  int;
  mapa_secoes    jsonb := '{}'::jsonb;
  mapa_campos    jsonb := '{}'::jsonb;
  r_secao        record;
  r_campo        record;
  nova_secao_id  uuid;
  novo_campo_id  uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem publicar versões.'
      using errcode = 'insufficient_privilege';
  end if;

  select form_id, versao, status
    into v_form_id, v_versao, v_status
    from public.form_versions
   where id = p_form_version_id
   for update;

  if not found then
    raise exception 'Versão % não encontrada.', p_form_version_id
      using errcode = 'no_data_found';
  end if;

  if v_status <> 'rascunho' then
    raise exception 'Só é possível publicar uma versão em rascunho (status atual: %).', v_status
      using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.form_sections where form_version_id = p_form_version_id) then
    raise exception 'Não é possível publicar uma versão sem seções.'
      using errcode = 'check_violation';
  end if;

  -- Arquiva a publicada anterior. O índice parcial `form_versions_uma_publicada`
  -- garante que exista no máximo uma; arquivar antes evita violá-lo.
  update public.form_versions
     set status = 'arquivada'
   where form_id = v_form_id
     and status = 'publicada';

  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         publicada_por   = auth.uid(),
         changelog       = coalesce(p_changelog, changelog),
         schema_snapshot = public.montar_schema_snapshot(p_form_version_id)
   where id = p_form_version_id;

  -- Abre o próximo rascunho clonando a estrutura recém-publicada.
  select coalesce(max(versao), 0) + 1 into v_proximo_num
    from public.form_versions where form_id = v_form_id;

  insert into public.form_versions (form_id, versao, status, created_by)
  values (v_form_id, v_proximo_num, 'rascunho', auth.uid())
  returning id into v_nova_versao;

  for r_secao in
    select * from public.form_sections
     where form_version_id = p_form_version_id order by ordem
  loop
    insert into public.form_sections (form_version_id, ordem, titulo, descricao)
    values (v_nova_versao, r_secao.ordem, r_secao.titulo, r_secao.descricao)
    returning id into nova_secao_id;

    mapa_secoes := mapa_secoes || jsonb_build_object(r_secao.id::text, nova_secao_id::text);
  end loop;

  for r_campo in
    select ff.* from public.form_fields ff
      join public.form_sections fs on fs.id = ff.form_section_id
     where fs.form_version_id = p_form_version_id
     order by fs.ordem, ff.ordem
  loop
    insert into public.form_fields (
      form_section_id, form_version_id, ordem, chave, label, tipo, obrigatorio,
      placeholder, ajuda, config, condicional, mapeia_projeto, largura
    )
    values (
      (mapa_secoes ->> r_campo.form_section_id::text)::uuid,
      v_nova_versao,
      r_campo.ordem, r_campo.chave, r_campo.label, r_campo.tipo, r_campo.obrigatorio,
      r_campo.placeholder, r_campo.ajuda, r_campo.config, r_campo.condicional,
      r_campo.mapeia_projeto, r_campo.largura
    )
    returning id into novo_campo_id;

    mapa_campos := mapa_campos || jsonb_build_object(r_campo.id::text, novo_campo_id::text);
  end loop;

  insert into public.form_field_options (form_field_id, ordem, valor, rotulo, permite_texto_livre)
  select
    (mapa_campos ->> fo.form_field_id::text)::uuid,
    fo.ordem, fo.valor, fo.rotulo, fo.permite_texto_livre
  from public.form_field_options fo
  join public.form_fields ff on ff.id = fo.form_field_id
  join public.form_sections fs on fs.id = ff.form_section_id
  where fs.form_version_id = p_form_version_id;

  -- Avisa os administradores de que há uma nova versão vigente.
  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, entidade, entidade_id, link)
  select
    null,
    'nova_versao',
    'Nova versão publicada',
    format('O formulário "%s" passou a vigorar na versão %s.', f.nome, v_versao),
    'form_versions',
    p_form_version_id,
    '/admin/formularios/' || f.id
  from public.forms f where f.id = v_form_id;

  return v_nova_versao;
end;
$$;

comment on function public.publicar_versao_formulario is
  'Publica um rascunho (congelando schema_snapshot) e abre a próxima versão clonada.';
