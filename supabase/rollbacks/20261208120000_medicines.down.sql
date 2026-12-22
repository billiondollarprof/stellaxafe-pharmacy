-- =============================================================================
-- 20261208120000_medicines.down.sql: takes the medicine list back out.
-- Puts the foundation's start_place back as it was, then drops the
-- functions, the tables and the unit list. Run only on a throwaway or testing
-- database; on live it removes every pharmacy's medicine list.
-- =============================================================================

create or replace function private.start_place(place_name text, admin_email text, admin_name text)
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
  return new_id;
end;
$$;

drop table public.medicine_barcodes;
drop table public.medicines;
drop table private.starter_medicines;

drop function public.add_medicine(text, text, public.medicine_unit, integer, integer, text);
drop function public.edit_medicine(bigint, text, text, public.medicine_unit, integer, integer, boolean, text);
drop function public.confirm_medicine(bigint);
drop function public.teach_barcode(bigint, text);
drop function private.add_medicine(text, text, public.medicine_unit, integer, integer, text);
drop function private.edit_medicine(bigint, text, text, public.medicine_unit, integer, integer, boolean, text);
drop function private.confirm_medicine(bigint);
drop function private.teach_barcode(bigint, text);
drop function private.can_manage_medicines();

drop type public.medicine_unit;
