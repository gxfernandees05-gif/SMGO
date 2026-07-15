-- =============================================================================
-- SMGO :: situação do projeto (concluído / paralisado / cancelado)
--
-- Função SECURITY DEFINER: ignora o RLS (que só deixa o admin alterar projetos)
-- mas impõe a permissão dentro dela — admin, OU usuário ativo da MESMA secretaria
-- do projeto. Muda a fase e grava um evento na timeline com data e motivo.
-- =============================================================================

create or replace function public.mudar_situacao_projeto(
  p_projeto_id uuid,
  p_situacao   public.projeto_fase,
  p_data       date,
  p_motivo     text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_secretaria uuid;
  v_nome       text;
  v_titulo     text;
begin
  if p_situacao not in ('concluido', 'paralisado', 'cancelado') then
    raise exception 'Situação inválida.' using errcode = 'check_violation';
  end if;

  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo.' using errcode = 'check_violation';
  end if;

  select secretaria_id, nome into v_secretaria, v_nome
    from public.projetos where id = p_projeto_id;

  if not found then
    raise exception 'Projeto não encontrado.' using errcode = 'no_data_found';
  end if;

  -- Permissão: admin, ou usuário ativo vinculado à secretaria do projeto.
  if not (
    public.is_admin()
    or (public.is_ativo() and v_secretaria is not null and v_secretaria = public.current_secretaria())
  ) then
    raise exception 'Você não tem permissão para alterar a situação deste projeto.'
      using errcode = 'insufficient_privilege';
  end if;

  v_titulo := case p_situacao
    when 'concluido'  then 'Projeto concluído'
    when 'paralisado' then 'Projeto paralisado'
    when 'cancelado'  then 'Projeto cancelado'
  end;

  update public.projetos set fase = p_situacao where id = p_projeto_id;

  insert into public.projeto_eventos (projeto_id, tipo, titulo, descricao, usuario_id, ocorrido_em, metadata)
  values (
    p_projeto_id, 'situacao', v_titulo, btrim(p_motivo), auth.uid(),
    (p_data::timestamp + interval '12 hours'),
    jsonb_build_object('situacao', p_situacao, 'data', p_data)
  );
end;
$$;

comment on function public.mudar_situacao_projeto is
  'Concluir/paralisar/cancelar um projeto (admin ou secretaria do projeto). Registra evento na timeline.';

grant execute on function public.mudar_situacao_projeto(uuid, public.projeto_fase, date, text) to authenticated;
