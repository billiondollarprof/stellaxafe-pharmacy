-- =============================================================================
-- Undo for 20261229131821_place_address.sql
--
-- Puts the shorter setup back and removes the country. The addresses already
-- saved stay. Removing the country loses it, so on a database in use this
-- needs Anthony's yes first.
-- =============================================================================

drop function public.finish_setup(text, text, public.place_kind, text, text, text, text, text);
drop function private.finish_setup(text, text, public.place_kind, text, text, text, text, text);

create function private.finish_setup(
  person_name text, place_name text, place public.place_kind,
  place_state text default null, place_phone text default null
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
  set state = nullif(trim(place_state), ''), phone = nullif(trim(place_phone), '')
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
  place_state text default null, place_phone text default null
)
returns text language sql security invoker set search_path = ''
as $$ select private.finish_setup(person_name, place_name, place, place_state, place_phone); $$;

revoke execute on function private.finish_setup(text, text, public.place_kind, text, text) from public, anon;
revoke execute on function public.finish_setup(text, text, public.place_kind, text, text) from public, anon;
grant  execute on function private.finish_setup(text, text, public.place_kind, text, text) to authenticated;
grant  execute on function public.finish_setup(text, text, public.place_kind, text, text) to authenticated;

alter table public.places drop column country;
