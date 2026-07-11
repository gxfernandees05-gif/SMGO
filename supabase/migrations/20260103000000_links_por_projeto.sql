-- =============================================================================
-- SMGO :: 17 :: Links amarrados a um projeto (progressão de fases)
--
-- Um link público pode, agora, apontar para um PROJETO específico. Quando
-- aponta:
--   · o envio ATUALIZA aquele projeto (após aprovação) em vez de criar outro;
--   · a fase do projeto avança conforme o formulário respondido;
--   · os campos de "Informações Gerais" já vêm preenchidos a partir da última
--     submissão do projeto — a pessoa só preenche o que é novo daquela fase.
--
-- Todo o histórico é preservado: cada envio continua sendo um registro imutável
-- em `submissions`, ligado à sua versão de formulário.
-- =============================================================================

alter table public.links_publicos
  add column if not exists projeto_id uuid references public.projetos (id) on delete cascade;

create index if not exists links_publicos_projeto_idx
  on public.links_publicos (projeto_id) where projeto_id is not null;

comment on column public.links_publicos.projeto_id is
  'Quando preenchido, os envios deste link atualizam este projeto (progressão de fase) em vez de criar um novo.';

-- -----------------------------------------------------------------------------
-- Pré-preenchimento: Informações Gerais da última submissão do projeto
--
-- Chaves compartilhadas pelos três formulários na seção "Informações Gerais".
-- São as únicas promovidas para a nova fase; identificação e campos específicos
-- da fase ficam em branco.
-- -----------------------------------------------------------------------------
create or replace function public.prefill_informacoes_gerais(p_projeto_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with ultima as (
    select s.dados
      from public.submissions s
     where s.projeto_id = p_projeto_id
       and s.status <> 'rascunho'
     order by s.created_at desc
     limit 1
  )
  select coalesce(
    (
      select jsonb_object_agg(e.key, e.value)
        from ultima, jsonb_each(ultima.dados) as e
       where e.key in (
         'nome_projeto', 'objetivo_projeto', 'endereco_referencia', 'bairro', 'coordenadas'
       )
         and public.valor_preenchido(e.value)
    ),
    '{}'::jsonb
  );
$$;

comment on function public.prefill_informacoes_gerais is
  'Valores da seção Informações Gerais (nome, objetivo, endereço, bairro, coordenadas) da submissão mais recente do projeto.';

-- =============================================================================
-- obter_formulario_publico :: agora inclui `projeto` e `prefill` quando o
-- link está amarrado a um projeto.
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
    -- Projeto vinculado (null quando o link é de criação de projeto novo).
    'projeto', case
      when v_link.projeto_id is null then null
      else (
        select jsonb_build_object('id', p.id, 'codigo', p.codigo, 'nome', p.nome, 'fase', p.fase)
          from public.projetos p where p.id = v_link.projeto_id
      )
    end,
    -- Só há prefill quando o link está amarrado a um projeto.
    'prefill', case
      when v_link.projeto_id is null then '{}'::jsonb
      else public.prefill_informacoes_gerais(v_link.projeto_id)
    end,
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
-- enviar_submissao_publica :: herda o projeto_id do link (atualiza, não cria).
-- Mantém a moderação: entra como 'em_analise'; ao aprovar, o trigger de
-- promoção atualiza o projeto vinculado e avança a fase.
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
    form_id, form_version_id, link_publico_id, projeto_id, status, dados,
    secretaria_id, bairro_id, empresa_id,
    preenchido_por_nome, preenchido_por_email, submitted_at
  ) values (
    v_link.form_id, v_versao_id, v_link.id, v_link.projeto_id, 'em_analise', p_dados,
    v_link.secretaria_id, p_bairro_id, p_empresa_id,
    btrim(p_nome), lower(btrim(p_email)), now()
  )
  returning * into v_sub;

  update public.links_publicos set usos = usos + 1 where id = v_link.id;

  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (null, lower(btrim(p_email)), 'criacao', 'submissions', v_sub.id,
     format('Envio por link público (protocolo %s).', v_sub.protocolo),
     public.request_ip(), public.request_user_agent(),
     jsonb_build_object('link_publico_id', v_link.id, 'projeto_id', v_link.projeto_id,
                        'token_sufixo', right(p_token, 6)));

  return jsonb_build_object('protocolo', v_sub.protocolo, 'submission_id', v_sub.id);
end;
$$;

grant execute on function public.prefill_informacoes_gerais(uuid) to authenticated;
