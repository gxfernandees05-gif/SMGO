-- =============================================================================
-- SMGO :: 18 :: Envio público sem identificação de quem preenche
--
-- O formulário público deixou de coletar "Quem está preenchendo" (nome/e-mail).
-- A submissão continua vinculada à SECRETARIA (pelo token do link); apenas a
-- identificação individual passa a ser opcional.
--
-- A assinatura da função é mantida (p_nome/p_email seguem existindo); só a
-- validação é relaxada — vazio é aceito e gravado como NULL.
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
  v_nome      text := nullif(btrim(coalesce(p_nome, '')), '');
  v_email     text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' or p_dados = '{}'::jsonb then
    raise exception 'Nenhuma resposta enviada.' using errcode = 'check_violation';
  end if;

  -- Nome e e-mail são OPCIONAIS. Se um e-mail vier, precisa ter formato válido.
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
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
    v_nome, v_email, now()
  )
  returning * into v_sub;

  update public.links_publicos set usos = usos + 1 where id = v_link.id;

  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (null, v_email, 'criacao', 'submissions', v_sub.id,
     format('Envio por link público (protocolo %s).', v_sub.protocolo),
     public.request_ip(), public.request_user_agent(),
     jsonb_build_object('link_publico_id', v_link.id, 'projeto_id', v_link.projeto_id,
                        'token_sufixo', right(p_token, 6)));

  return jsonb_build_object('protocolo', v_sub.protocolo, 'submission_id', v_sub.id);
end;
$$;
