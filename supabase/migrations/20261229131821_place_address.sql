-- =============================================================================
-- 20261229131821_place_address.sql
--
-- What: a place's country, and a setup that also saves the country, the local
-- government and the full address.
--
-- Why: Anthony, 2026-12-29 (request 357): "you can add a local government and
-- then the country... the complete address and their business phone number",
-- because receipts print them. public.places already holds address, area (the
-- local government), state and phone; only the country is new.
--
-- Access: unchanged. Staff read their own place, and only its admin may change
-- it (the rules places_read and places_admin_update).
-- Undo: supabase/rollbacks/20261229131821_place_address.down.sql
-- =============================================================================

-- ===== 1. The country =========================================================
alter table public.places
  add column country text not null default 'Nigeria'
  check (length(trim(country)) between 2 and 60);

grant update (country) on public.places to authenticated;


-- ===== 2. The setup saves the address too =====================================
-- The same function as before, with three more answers at the end. A function's
-- answers cannot be added to in place, so the old one is taken away first.

drop function public.finish_setup(text, text, public.place_kind, text, text);
drop function private.finish_setup(text, text, public.place_kind, text, text);

create function private.finish_setup(
  person_name text, place_name text, place public.place_kind,
  place_state text default null, place_phone text default null,
  place_country text default 'Nigeria', place_area text default null,
  place_address text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me_id   uuid := (select auth.uid());
  my_mail text;
  mine    public.staff;
  code    private.setup_codes;
  new_id  bigint;
begin
  if me_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if person_name is null or length(trim(person_name)) not between 2 and 120 then
    raise exception 'A name is needed' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('setup:' || me_id::text));
  select lower(email) into my_mail from auth.users where id = me_id;

  select * into mine from public.staff where id = me_id for update;
  if found and mine.revoked_at is null then
    if exists (select 1 from private.setup_codes
               where place_id = mine.place_id and given_email = my_mail
                 and finished_at > now() - interval '10 minutes') then
      return 'done';
    end if;
    return 'has_place';
  end if;

  select * into code from private.setup_codes
  where given_email = my_mail and redeemed_at is not null and finished_at is null and cancelled_at is null
  order by redeemed_at limit 1
  for update;
  if not found then return 'not_open'; end if;
  if code.only_kind is not null and code.only_kind <> place then return 'kind_not_paid'; end if;
  if place is null or not private.kind_is_open(place) then return 'kind_not_open'; end if;

  new_id := private.new_place(place_name, place);
  update public.places
  set state   = nullif(trim(place_state), ''),
      phone   = nullif(trim(place_phone), ''),
      country = coalesce(nullif(trim(place_country), ''), 'Nigeria'),
      area    = nullif(trim(place_area), ''),
      address = nullif(trim(place_address), '')
  where id = new_id;

  if mine.id is null then
    insert into public.staff (id, place_id, full_name, email, role)
    values (me_id, new_id, trim(person_name), my_mail, 'admin');
  else
    -- Removed from another place before: that place keeps the name.
    insert into public.past_staff (place_id, staff_id, full_name, role)
    values (mine.place_id, mine.id, mine.full_name, mine.role)
    on conflict (place_id, staff_id)
      do update set full_name = excluded.full_name, role = excluded.role, moved_at = now();
    update public.staff
    set place_id = new_id, full_name = trim(person_name), role = 'admin', is_active = true,
        revoked_at = null, pin_hash = null, pin_failed_attempts = 0
    where id = me_id;
  end if;

  update private.setup_codes set place_id = new_id, finished_at = now() where id = code.id;
  return 'done';
end;
$$;

create function public.finish_setup(
  person_name text, place_name text, place public.place_kind,
  place_state text default null, place_phone text default null,
  place_country text default 'Nigeria', place_area text default null,
  place_address text default null
)
returns text language sql security invoker set search_path = ''
as $$
  select private.finish_setup(person_name, place_name, place, place_state, place_phone,
                              place_country, place_area, place_address);
$$;


-- ===== 3. Who may use it: somebody signed in, as before =======================
revoke execute on function private.finish_setup(text, text, public.place_kind, text, text, text, text, text) from public, anon;
revoke execute on function public.finish_setup(text, text, public.place_kind, text, text, text, text, text) from public, anon;
grant  execute on function private.finish_setup(text, text, public.place_kind, text, text, text, text, text) to authenticated;
grant  execute on function public.finish_setup(text, text, public.place_kind, text, text, text, text, text) to authenticated;
