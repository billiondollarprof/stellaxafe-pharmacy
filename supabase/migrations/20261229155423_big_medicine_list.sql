-- =============================================================================
-- 20261229155423_big_medicine_list.sql
--
-- What this is: one big list of medicines and supplies that every pharmacy
-- searches, and the two functions the app uses: search it, and put a line
-- from it onto the pharmacy's own list.
--
-- Why: Anthony, 2026-12-29 (request 374): "populate it with as much medicines
-- as possible... they have no need of entering the name, because our system
-- has most of the medicine that people buy."
--
-- Rules:
--   - One shared copy, not one for each pharmacy, so the database stays small.
--   - The ready made starter list still goes to each new pharmacy, as before.
--   - Any staff member of a place with medicines may add from it. The line is
--     "Not checked" until the admin or pharmacist confirms it, like a starter.
--   - The lines come in the next file, from NAFDAC's public register.
--
-- Never: let a pharmacy change the big list, or read it except by searching.
-- =============================================================================


-- ===== 1. The big list =====

create table private.medicine_catalogue (
  id          bigint generated always as identity primary key,
  name        text not null check (length(trim(name)) between 2 and 120),
  -- What is in it, so "paracetamol" finds Panadol too.
  ingredient  text check (ingredient is null or length(ingredient) between 1 and 160),
  strength    text check (strength is null or length(trim(strength)) between 1 and 60),
  unit        public.medicine_unit not null,
  kind        text not null default 'medicine' check (kind in ('medicine', 'supply')),
  per_card    integer check (per_card is null or per_card between 1 and 1000),
  per_pack    integer check (per_pack is null or per_pack between 1 and 100000)
);

create unique index medicine_catalogue_one_per_strength
  on private.medicine_catalogue (lower(trim(name)), lower(trim(coalesce(strength, ''))));

revoke all on private.medicine_catalogue from public, anon, authenticated;
alter table private.medicine_catalogue enable row level security;

-- The starter lines first, in our own spelling.
insert into private.medicine_catalogue (name, strength, unit, kind)
select s.name, s.strength, s.unit, s.kind from private.starter_medicines s order by s.id
on conflict do nothing;


-- ===== 2. The ingredient on a pharmacy's own line =====

alter table public.medicines add column ingredient text
  check (ingredient is null or length(ingredient) between 1 and 160);


-- ===== 3. Searching the big list =====
-- Answers up to 40 lines that are not on this pharmacy's list yet. Names that
-- start with the letters come first, then a later word, then the ingredient.

create function private.search_catalogue(words text, want_kind text default 'medicine')
returns table (id bigint, name text, ingredient text, strength text,
               unit public.medicine_unit, kind text, per_card integer, per_pack integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  place   bigint := private.my_place();
  letters text := lower(trim(coalesce(words, '')));
begin
  if place is null or not private.place_has('medicines') then
    raise exception 'Only a place with medicines can search the list' using errcode = '42501';
  end if;
  if length(letters) < 2 or length(letters) > 60 then
    return;
  end if;
  return query
  select c.id, c.name, c.ingredient, c.strength, c.unit, c.kind, c.per_card, c.per_pack
  from private.medicine_catalogue c
  where c.kind = want_kind
    and (strpos(' ' || replace(lower(c.name), '-', ' '), ' ' || replace(letters, '-', ' ')) > 0
         or strpos(' ' || lower(coalesce(c.ingredient, '')), ' ' || letters) > 0)
    and not exists (
      select 1 from public.medicines m
      where m.place_id = place
        and lower(trim(m.name)) = lower(trim(c.name))
        and lower(trim(coalesce(m.strength, ''))) = lower(trim(coalesce(c.strength, '')))
    )
  order by
    case
      when starts_with(lower(c.name), letters) then 1
      when strpos(' ' || replace(lower(c.name), '-', ' '), ' ' || replace(letters, '-', ' ')) > 0 then 2
      else 3
    end,
    lower(c.name), c.strength
  limit 40;
end;
$$;


-- ===== 4. Putting a line on the pharmacy's own list =====
-- Two taps, or two people at once, give one line: the lock is the same one
-- that add_medicine takes.

create function private.add_from_catalogue(catalogue_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  line     private.medicine_catalogue;
  found_id bigint;
begin
  if place is null or not private.place_has('medicines') then
    raise exception 'Only staff can add to the medicine list' using errcode = '42501';
  end if;
  select * into line from private.medicine_catalogue c where c.id = catalogue_id;
  if line.id is null then
    raise exception 'That medicine is not on the big list' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext(
    'medicine:' || place || ':' || lower(trim(line.name)) || ':' || lower(trim(coalesce(line.strength, '')))));
  select m.id into found_id from public.medicines m
  where m.place_id = place
    and lower(trim(m.name)) = lower(trim(line.name))
    and lower(trim(coalesce(m.strength, ''))) = lower(trim(coalesce(line.strength, '')));
  if found_id is not null then
    return found_id;
  end if;
  insert into public.medicines
    (place_id, name, ingredient, strength, unit, kind, per_card, per_pack, status, source, added_by)
  values
    (place, line.name, line.ingredient, line.strength, line.unit, line.kind, line.per_card,
     line.per_pack, 'standard', 'starter', (select auth.uid()))
  returning id into found_id;
  return found_id;
end;
$$;


-- ===== 5. The public doors, and who may use them =====

create function public.search_catalogue(words text, want_kind text default 'medicine')
returns table (id bigint, name text, ingredient text, strength text,
               unit public.medicine_unit, kind text, per_card integer, per_pack integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.search_catalogue(words, want_kind); $$;

create function public.add_from_catalogue(catalogue_id bigint)
returns bigint language sql security invoker set search_path = ''
as $$ select private.add_from_catalogue(catalogue_id); $$;

revoke execute on function private.search_catalogue(text, text) from public, anon;
revoke execute on function private.add_from_catalogue(bigint) from public, anon;
revoke execute on function public.search_catalogue(text, text) from public, anon;
revoke execute on function public.add_from_catalogue(bigint) from public, anon;
grant execute on function private.search_catalogue(text, text) to authenticated;
grant execute on function private.add_from_catalogue(bigint) to authenticated;
grant execute on function public.search_catalogue(text, text) to authenticated;
grant execute on function public.add_from_catalogue(bigint) to authenticated;
