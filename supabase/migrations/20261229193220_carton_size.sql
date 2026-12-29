-- =============================================================================
-- 20261229193220_carton_size.sql
--
-- What this is: how many are in a carton, and remembering the card, pack and
-- carton sizes the first time a delivery needs them.
--
-- Why: Anthony, 2026-12-29 (request 380): "that I asked once and remembers is
-- okay... the SQL for remembering the carton size, you can run that SQL."
-- Stock is counted in the smallest unit (tablets), so "2 cartons" needs to
-- know what is in one. It is asked once, then never again.
--
-- Rules:
--   - Every size is in the smallest unit: a carton of 10 packs of 100 is 1000.
--   - The store keeper fills a size that is empty. Only the admin and the
--     pharmacist change one that is already there.
--   - Empty means "leave it as it is"; 0 means "not known" (admin, pharmacist).
--
-- Never: change what is in the store. A size only helps the next count.
-- =============================================================================


-- ===== 1. The carton, beside the card and the pack =====

alter table public.medicines
  add column per_carton integer check (per_carton is null or per_carton between 1 and 1000000);


-- ===== 2. Remembering the sizes =====

create function private.remember_sizes(
  med_id bigint, card_size integer, pack_size integer, carton_size integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place   bigint := private.my_place();
  manager boolean := private.can_manage_medicines();
begin
  if place is null or not private.place_has('medicines')
     or not private.has_role(array['admin', 'pharmacist', 'store_keeper']::public.staff_role[]) then
    raise exception 'Only the admin, the pharmacist or the store keeper can do this'
      using errcode = '42501';
  end if;
  update public.medicines m
  set per_card = case when card_size is null or (not manager and m.per_card is not null)
                      then m.per_card else nullif(card_size, 0) end,
      per_pack = case when pack_size is null or (not manager and m.per_pack is not null)
                      then m.per_pack else nullif(pack_size, 0) end,
      per_carton = case when carton_size is null or (not manager and m.per_carton is not null)
                        then m.per_carton else nullif(carton_size, 0) end
  where m.id = med_id and m.place_id = place;
  if not found then
    raise exception 'That medicine is not on your list' using errcode = 'P0002';
  end if;
end;
$$;


-- ===== 3. The public door, and who may use it =====

create function public.remember_sizes(
  med_id bigint, card_size integer, pack_size integer, carton_size integer
)
returns void language sql security invoker set search_path = ''
as $$ select private.remember_sizes(med_id, card_size, pack_size, carton_size); $$;

revoke execute on function private.remember_sizes(bigint, integer, integer, integer) from public, anon;
revoke execute on function public.remember_sizes(bigint, integer, integer, integer) from public, anon;
grant execute on function private.remember_sizes(bigint, integer, integer, integer) to authenticated;
grant execute on function public.remember_sizes(bigint, integer, integer, integer) to authenticated;
