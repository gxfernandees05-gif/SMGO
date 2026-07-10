-- =============================================================================
-- SMGO :: 10 :: Row Level Security
--
-- Princípio: NEGAR por padrão. RLS habilitado em todas as tabelas de negócio.
-- O usuário comum enxerga apenas os formulários publicados e as próprias
-- submissões. Nada de projetos, histórico, auditoria ou cadastros.
-- =============================================================================

alter table public.secretarias        enable row level security;
alter table public.departamentos      enable row level security;
alter table public.empresas           enable row level security;
alter table public.bairros            enable row level security;
alter table public.profiles           enable row level security;
alter table public.permissoes         enable row level security;
alter table public.role_permissoes    enable row level security;
alter table public.usuario_permissoes enable row level security;
alter table public.forms              enable row level security;
alter table public.form_versions      enable row level security;
alter table public.form_sections      enable row level security;
alter table public.form_fields        enable row level security;
alter table public.form_field_options enable row level security;
alter table public.projetos           enable row level security;
alter table public.projeto_eventos    enable row level security;
alter table public.comentarios        enable row level security;
alter table public.submissions        enable row level security;
alter table public.submission_answers enable row level security;
alter table public.arquivos           enable row level security;
alter table public.notificacoes       enable row level security;
alter table public.configuracoes      enable row level security;
alter table public.historico          enable row level security;
alter table public.auditoria          enable row level security;

-- =============================================================================
-- profiles
-- =============================================================================
drop policy if exists profiles_select_proprio on public.profiles;
create policy profiles_select_proprio on public.profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_admin());

drop policy if exists profiles_update_proprio on public.profiles;
create policy profiles_update_proprio on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.is_ativo())
  with check (id = auth.uid());

drop policy if exists profiles_admin_tudo on public.profiles;
create policy profiles_admin_tudo on public.profiles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- RLS não compara OLD com NEW. Sem isto, `profiles_update_proprio` deixaria o
-- usuário se promover a admin ou se desbloquear editando o próprio registro.
create or replace function public.tg_protege_campos_sensiveis_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- auth.uid() nulo = não há usuário autenticado no contexto: é a service_role
  -- (rotas administrativas de criação/elevação de usuário), uma migration ou o
  -- seed. Esses caminhos já exigem a chave secreta do servidor. Sem esta saída,
  -- nem o próprio administrador conseguiria definir o papel de um usuário,
  -- porque a service_role não carrega JWT e is_admin() seria sempre falso.
  if auth.uid() is null then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'Alteração de papel não permitida.' using errcode = 'insufficient_privilege';
  end if;

  if new.status is distinct from old.status then
    raise exception 'Alteração de status não permitida.' using errcode = 'insufficient_privilege';
  end if;

  if new.secretaria_id is distinct from old.secretaria_id then
    raise exception 'Alteração de secretaria não permitida.' using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protege_campos_sensiveis on public.profiles;
create trigger profiles_protege_campos_sensiveis
  before update on public.profiles
  for each row execute function public.tg_protege_campos_sensiveis_profile();

-- =============================================================================
-- Cadastros de apoio :: leitura para todos autenticados, escrita só admin
-- =============================================================================
drop policy if exists secretarias_select on public.secretarias;
create policy secretarias_select on public.secretarias
  for select to authenticated using (public.is_ativo());
drop policy if exists secretarias_admin on public.secretarias;
create policy secretarias_admin on public.secretarias
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists departamentos_select on public.departamentos;
create policy departamentos_select on public.departamentos
  for select to authenticated using (public.is_ativo());
drop policy if exists departamentos_admin on public.departamentos;
create policy departamentos_admin on public.departamentos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists empresas_select on public.empresas;
create policy empresas_select on public.empresas
  for select to authenticated using (public.is_ativo());
drop policy if exists empresas_admin on public.empresas;
create policy empresas_admin on public.empresas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists bairros_select on public.bairros;
create policy bairros_select on public.bairros
  for select to authenticated using (public.is_ativo());
drop policy if exists bairros_admin on public.bairros;
create policy bairros_admin on public.bairros
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists configuracoes_select on public.configuracoes;
create policy configuracoes_select on public.configuracoes
  for select to authenticated using (public.is_ativo());
drop policy if exists configuracoes_admin on public.configuracoes;
create policy configuracoes_admin on public.configuracoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Permissões :: somente admin
-- =============================================================================
drop policy if exists permissoes_admin on public.permissoes;
create policy permissoes_admin on public.permissoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists role_permissoes_admin on public.role_permissoes;
create policy role_permissoes_admin on public.role_permissoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists usuario_permissoes_admin on public.usuario_permissoes;
create policy usuario_permissoes_admin on public.usuario_permissoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- O usuário precisa enxergar as próprias permissões para a UI se adaptar.
drop policy if exists usuario_permissoes_select_proprio on public.usuario_permissoes;
create policy usuario_permissoes_select_proprio on public.usuario_permissoes
  for select to authenticated using (usuario_id = auth.uid());

-- =============================================================================
-- Formulários :: usuário só vê a versão PUBLICADA
-- =============================================================================
drop policy if exists forms_select on public.forms;
create policy forms_select on public.forms
  for select to authenticated
  using (public.is_ativo() and (ativo or public.is_admin()));

drop policy if exists forms_admin on public.forms;
create policy forms_admin on public.forms
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists form_versions_select on public.form_versions;
create policy form_versions_select on public.form_versions
  for select to authenticated
  using (public.is_ativo() and (status = 'publicada' or public.is_admin()));

drop policy if exists form_versions_admin on public.form_versions;
create policy form_versions_admin on public.form_versions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Uma seção/campo/opção é visível se a sua versão for visível.
drop policy if exists form_sections_select on public.form_sections;
create policy form_sections_select on public.form_sections
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.form_versions fv
       where fv.id = form_version_id and fv.status = 'publicada'
    )
  );
drop policy if exists form_sections_admin on public.form_sections;
create policy form_sections_admin on public.form_sections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists form_fields_select on public.form_fields;
create policy form_fields_select on public.form_fields
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.form_versions fv
       where fv.id = form_version_id and fv.status = 'publicada'
    )
  );
drop policy if exists form_fields_admin on public.form_fields;
create policy form_fields_admin on public.form_fields
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists form_field_options_select on public.form_field_options;
create policy form_field_options_select on public.form_field_options
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1
        from public.form_fields ff
        join public.form_versions fv on fv.id = ff.form_version_id
       where ff.id = form_field_id and fv.status = 'publicada'
    )
  );
drop policy if exists form_field_options_admin on public.form_field_options;
create policy form_field_options_admin on public.form_field_options
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Submissões :: o usuário só toca nas próprias, e só edita rascunho
-- =============================================================================
drop policy if exists submissions_select_proprio on public.submissions;
create policy submissions_select_proprio on public.submissions
  for select to authenticated
  using (created_by = auth.uid() and public.is_ativo());

drop policy if exists submissions_select_admin on public.submissions;
create policy submissions_select_admin on public.submissions
  for select to authenticated using (public.is_admin());

drop policy if exists submissions_insert_proprio on public.submissions;
create policy submissions_insert_proprio on public.submissions
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_ativo()
    -- Só é possível responder a uma versão publicada.
    and exists (
      select 1 from public.form_versions fv
       where fv.id = form_version_id and fv.status = 'publicada'
    )
  );

-- USING filtra as linhas editáveis (só rascunho); WITH CHECK impede que a
-- linha resultante escape do escopo do usuário.
drop policy if exists submissions_update_rascunho on public.submissions;
create policy submissions_update_rascunho on public.submissions
  for update to authenticated
  using (created_by = auth.uid() and status = 'rascunho' and public.is_ativo())
  with check (created_by = auth.uid() and status in ('rascunho', 'enviado'));

drop policy if exists submissions_delete_rascunho on public.submissions;
create policy submissions_delete_rascunho on public.submissions
  for delete to authenticated
  using (created_by = auth.uid() and status = 'rascunho' and public.is_ativo());

drop policy if exists submissions_admin on public.submissions;
create policy submissions_admin on public.submissions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Projeção derivada: leitura acompanha a submissão; escrita só pelos triggers
-- (SECURITY DEFINER, que ignora RLS). Nenhuma policy de INSERT/UPDATE/DELETE.
drop policy if exists submission_answers_select on public.submission_answers;
create policy submission_answers_select on public.submission_answers
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.submissions s
       where s.id = submission_id and s.created_by = auth.uid()
    )
  );

-- =============================================================================
-- Projetos :: escrita exclusiva do administrador
-- =============================================================================
drop policy if exists projetos_admin on public.projetos;
create policy projetos_admin on public.projetos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Leitura restrita à própria secretaria. Necessária para que o usuário vincule
-- um formulário de Licitação/Execução a um projeto já existente — sem isso ele
-- não conseguiria selecioná-lo. É read-only e não expõe área administrativa.
drop policy if exists projetos_select_secretaria on public.projetos;
create policy projetos_select_secretaria on public.projetos
  for select to authenticated
  using (
    public.is_ativo()
    and ativo
    and secretaria_id is not null
    and secretaria_id = public.current_secretaria()
  );

drop policy if exists projeto_eventos_admin on public.projeto_eventos;
create policy projeto_eventos_admin on public.projeto_eventos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists comentarios_select_admin on public.comentarios;
create policy comentarios_select_admin on public.comentarios
  for select to authenticated using (public.is_admin());

drop policy if exists comentarios_insert_admin on public.comentarios;
create policy comentarios_insert_admin on public.comentarios
  for insert to authenticated with check (public.is_admin() and usuario_id = auth.uid());

drop policy if exists comentarios_update_proprio on public.comentarios;
create policy comentarios_update_proprio on public.comentarios
  for update to authenticated
  using (usuario_id = auth.uid() and public.is_admin())
  with check (usuario_id = auth.uid());

drop policy if exists comentarios_delete_admin on public.comentarios;
create policy comentarios_delete_admin on public.comentarios
  for delete to authenticated using (public.is_admin());

-- =============================================================================
-- Arquivos
-- =============================================================================
drop policy if exists arquivos_select_proprio on public.arquivos;
create policy arquivos_select_proprio on public.arquivos
  for select to authenticated
  using (
    deleted_at is null
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.submissions s
         where s.id = submission_id and s.created_by = auth.uid()
      )
    )
  );

drop policy if exists arquivos_insert_proprio on public.arquivos;
create policy arquivos_insert_proprio on public.arquivos
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.is_ativo()
    and (
      public.is_admin()
      -- Usuário comum só anexa em submissão própria e ainda em rascunho.
      or exists (
        select 1 from public.submissions s
         where s.id = submission_id
           and s.created_by = auth.uid()
           and s.status = 'rascunho'
      )
    )
  );

drop policy if exists arquivos_admin on public.arquivos;
create policy arquivos_admin on public.arquivos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Notificações
-- =============================================================================
drop policy if exists notificacoes_select on public.notificacoes;
create policy notificacoes_select on public.notificacoes
  for select to authenticated
  using (
    usuario_id = auth.uid()
    -- usuario_id NULL = broadcast administrativo.
    or (usuario_id is null and public.is_admin())
  );

-- Marcar como lida é a única escrita permitida ao destinatário.
drop policy if exists notificacoes_update_propria on public.notificacoes;
create policy notificacoes_update_propria on public.notificacoes
  for update to authenticated
  using (usuario_id = auth.uid() or (usuario_id is null and public.is_admin()))
  with check (usuario_id = auth.uid() or (usuario_id is null and public.is_admin()));

drop policy if exists notificacoes_admin on public.notificacoes;
create policy notificacoes_admin on public.notificacoes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Histórico e auditoria :: append-only, leitura exclusiva do admin
--
-- Não há policy de INSERT: as escritas vêm de triggers/RPCs SECURITY DEFINER,
-- que rodam como owner e ignoram RLS. Não há policy de UPDATE/DELETE para
-- ninguém — nem para o admin.
-- =============================================================================
drop policy if exists historico_select_admin on public.historico;
create policy historico_select_admin on public.historico
  for select to authenticated using (public.is_admin());

drop policy if exists auditoria_select_admin on public.auditoria;
create policy auditoria_select_admin on public.auditoria
  for select to authenticated using (public.is_admin());

-- =============================================================================
-- Registro de auditoria pelo app (login, download, exportação...)
-- Único caminho de escrita disponível ao usuário autenticado.
-- =============================================================================
create or replace function public.registrar_auditoria(
  p_acao        public.audit_action,
  p_entidade    text default null,
  p_entidade_id uuid default null,
  p_descricao   text default null,
  p_metadata    jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Autenticação obrigatória.' using errcode = 'insufficient_privilege';
  end if;

  select email into v_email from public.profiles where id = auth.uid();

  insert into public.auditoria
    (usuario_id, usuario_email, acao, entidade, entidade_id, descricao, ip, user_agent, metadata)
  values
    (auth.uid(), v_email, p_acao, p_entidade, p_entidade_id, p_descricao,
     public.request_ip(), public.request_user_agent(), coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- =============================================================================
-- Grants (RLS restringe as linhas; o grant libera a tabela)
-- =============================================================================
grant usage on schema public to anon, authenticated;

grant select on
  public.vw_projetos_listagem,
  public.vw_dashboard_resumo,
  public.vw_projetos_por_secretaria,
  public.vw_projetos_por_fase,
  public.vw_projetos_por_bairro,
  public.vw_projetos_por_risco,
  public.vw_evolucao_mensal,
  public.vw_ranking_secretarias,
  public.vw_ranking_empresas,
  public.vw_projetos_mapa,
  public.vw_submissoes_listagem
to authenticated;

grant execute on function public.registrar_auditoria(public.audit_action, text, uuid, text, jsonb) to authenticated;
grant execute on function public.publicar_versao_formulario(uuid, text) to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.is_admin()  to authenticated;
grant execute on function public.is_ativo()  to authenticated;

-- Sequências usadas por DEFAULT em inserts feitos pelo usuário.
grant usage on sequence public.protocolo_seq      to authenticated;
grant usage on sequence public.projeto_codigo_seq to authenticated;
