-- =============================================================================
-- SMGO :: 11 :: Supabase Storage
--
-- Bucket privado `anexos`. Convenção de caminho:
--     anexos/{submission_id}/{uuid}-{nome_sanitizado}
-- O primeiro segmento do path é usado pelas policies para amarrar o objeto à
-- submissão e, por consequência, ao seu dono.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'anexos',
  'anexos',
  false,
  26214400, -- 25 MB
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword',
    'application/vnd.ms-excel',
    'image/png',
    'image/jpeg',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
on conflict (id) do nothing;

-- Dono da submissão referenciada pelo primeiro segmento do path.
create or replace function public.storage_submission_owner(caminho text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, storage, pg_temp
as $$
declare
  v_id uuid;
begin
  v_id := (storage.foldername(caminho))[1]::uuid;
  return (select created_by from public.submissions where id = v_id);
exception
  when others then
    return null;  -- primeiro segmento não é um uuid válido
end;
$$;

-- Leitura: dono do anexo ou administrador.
drop policy if exists anexos_select on storage.objects;
create policy anexos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'anexos'
    and (public.is_admin() or public.storage_submission_owner(name) = auth.uid())
  );

-- Upload: administrador, ou dono de uma submissão ainda em rascunho.
drop policy if exists anexos_insert on storage.objects;
create policy anexos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'anexos'
    and public.is_ativo()
    and (
      public.is_admin()
      or exists (
        select 1 from public.submissions s
         where s.id = (storage.foldername(name))[1]::uuid
           and s.created_by = auth.uid()
           and s.status = 'rascunho'
      )
    )
  );

-- Remoção: só administrador. O usuário "remove" via soft delete em
-- public.arquivos, preservando a trilha de auditoria.
drop policy if exists anexos_delete on storage.objects;
create policy anexos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'anexos' and public.is_admin());

drop policy if exists anexos_update on storage.objects;
create policy anexos_update on storage.objects
  for update to authenticated
  using (bucket_id = 'anexos' and public.is_admin())
  with check (bucket_id = 'anexos' and public.is_admin());
