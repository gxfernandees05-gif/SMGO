-- =============================================================================
-- SMGO :: 00.5 :: Funções utilitárias compartilhadas
-- =============================================================================

-- Mantém updated_at coerente sem depender da aplicação.
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Texto normalizado (sem acento, minúsculo) para busca e slugs.
-- IMMUTABLE para permitir uso em índices de expressão.
create or replace function public.slugify(input text)
returns text
language sql
immutable
strict
set search_path = extensions, public, pg_temp
as $$
  select trim(
    both '-' from regexp_replace(
      lower(unaccent(input)),
      '[^a-z0-9]+', '-', 'g'
    )
  );
$$;

-- Só remove acentos/caixa; usada nos índices GIN de busca textual.
create or replace function public.normalize_text(input text)
returns text
language sql
immutable
set search_path = extensions, public, pg_temp
as $$
  select lower(unaccent(coalesce(input, '')));
$$;

-- Valida CNPJ pelos dois dígitos verificadores (mod 11).
create or replace function public.is_valid_cnpj(doc text)
returns boolean
language plpgsql
immutable
as $$
declare
  d     text;
  nums  int[];
  w1    int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  w2    int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  soma  int;
  dv1   int;
  dv2   int;
  i     int;
begin
  if doc is null then
    return false;
  end if;

  d := regexp_replace(doc, '\D', '', 'g');

  if length(d) <> 14 then
    return false;
  end if;

  -- Rejeita sequências repetidas (00000000000000, 11111111111111, ...).
  if d ~ '^(\d)\1{13}$' then
    return false;
  end if;

  nums := array(select (regexp_split_to_table(d, ''))::int);

  soma := 0;
  for i in 1..12 loop
    soma := soma + nums[i] * w1[i];
  end loop;
  dv1 := 11 - (soma % 11);
  if dv1 >= 10 then dv1 := 0; end if;

  if dv1 <> nums[13] then
    return false;
  end if;

  soma := 0;
  for i in 1..13 loop
    soma := soma + nums[i] * w2[i];
  end loop;
  dv2 := 11 - (soma % 11);
  if dv2 >= 10 then dv2 := 0; end if;

  return dv2 = nums[14];
end;
$$;
