-- =============================================================================
-- Undo for 20261222120000_place_setup.sql
--
-- Closes the setup by code and puts start_place back. On a database in use it
-- removes what each place is, the codes, and the names of people who moved
-- on, so there it needs Anthony's yes in writing first.
-- =============================================================================

create function private.start_place(place_name text, admin_email text, admin_name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  insert into public.places (name) values (trim(place_name)) returning id into new_id;
  update public.staff_invites set status = 'replaced'
  where email = lower(trim(admin_email)) and status = 'waiting';
  insert into public.staff_invites (place_id, email, full_name, role)
  values (new_id, lower(trim(admin_email)), trim(admin_name), 'admin');
  insert into public.medicines (place_id, name, strength, unit, kind, status, source)
  select new_id, s.name, s.strength, s.unit, s.kind, 'standard', 'starter'
  from private.starter_medicines s
  order by s.id;
  return new_id;
end;
$$;

revoke execute on function private.start_place(text, text, text) from public, anon, authenticated;
grant  execute on function private.start_place(text, text, text) to service_role;

drop function public.finish_setup(text, text, public.place_kind, text, text);
drop function public.my_setup();
drop function public.open_setup_code(text, text, text, text);
drop function public.check_setup_code(text, text, text);
drop function setup_door.open_code(text, text, text, text);
drop function setup_door.check_code(text, text, text);
drop schema setup_door;
drop function private.finish_setup(text, text, public.place_kind, text, text);
drop function private.my_setup();
drop function private.new_place(text, public.place_kind);

create or replace function private.only_invited_sign_ups()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'supabase_auth_admin' and not private.has_waiting_invite(new.email) then
    raise exception 'Pharmacy: this email has no waiting invitation' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop function private.has_open_setup(text);
drop function private.open_setup_code(text, text, text, text);
drop function private.check_setup_code(text, text, text);
drop function private.try_setup_code(text, text);
drop function private.is_app_server(text);
drop function private.cancel_setup_code(text);
drop function private.make_setup_code(text, public.place_kind);
drop function private.scramble(text);
drop table private.setup_visitors;
drop table private.setup_codes;
drop table public.past_staff;

drop trigger staff_keep_one_admin on public.staff;
drop function private.keep_one_admin();
drop trigger staff_role_fits on public.staff;
drop trigger staff_invites_role_fits on public.staff_invites;
drop function private.role_fits_place();

alter policy medicines_read on public.medicines using (
    place_id = (select private.my_place())
    and (status = 'standard' or added_by = (select auth.uid()) or (select private.can_manage_medicines()))
  );
alter policy medicine_barcodes_read on public.medicine_barcodes using (place_id = (select private.my_place()));
drop trigger medicines_needs_part on public.medicines;
drop trigger medicine_barcodes_needs_part on public.medicine_barcodes;
drop function private.needs_medicines();

create or replace function private.can_manage_medicines()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(array['admin', 'pharmacist']::public.staff_role[]);
$$;

drop function private.place_has(text);
drop function private.kind_is_open(public.place_kind);
drop function private.kind_has(public.place_kind, text);
alter table public.places drop column kind;
drop type public.place_kind;
