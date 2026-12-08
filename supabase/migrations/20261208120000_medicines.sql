-- =============================================================================
-- 20261208120000_medicines.sql
--
-- What this is: each pharmacy's medicine list. One line is one medicine at
-- one strength (Amoxicillin 500 mg capsule), with the unit it is counted in
-- and, when known, how many units are on a card and in a pack. Barcodes are
-- taught to a line once and then known for everybody in that pharmacy. A
-- new pharmacy starts with a starter list of medicines common in Nigeria.
--
-- Why: the plan, step 2 (docs/PLAN.md), and Anthony's words: request 286
-- (2026-12-06) "each medicine button has its own menu" of strengths; request
-- 305 (2026-12-08) "The scanner is okay"; Rhema's rule "pick, never type":
-- what is typed with Other is kept for everybody once it is confirmed.
--
-- Rules:
--   - Every row belongs to one pharmacy and only its staff see it.
--   - The owner and the pharmacist add lines as standard, edit them and
--     switch them off. Sales and the store keeper add a line as pending:
--     only they and the confirmers see it until the owner or pharmacist
--     confirms it. Nobody deletes a line.
--   - The same name and strength is never listed twice in one pharmacy
--     (any letter case).
--   - Any active staff member can teach a barcode to a line; a barcode
--     belongs to one line per pharmacy.
--   - Every write goes through a function, so the app is never trusted with
--     the pharmacy, the status or the author.
--
-- Never: let one pharmacy see, change or teach anything on another's list.
-- =============================================================================


-- ===== 1. The units a medicine is counted in ==================================
-- The smallest thing sold on its own: a tablet, a bottle, a sachet.

create type public.medicine_unit as enum (
  'tablet', 'capsule', 'bottle', 'sachet', 'vial', 'ampoule', 'tube',
  'suppository', 'pessary', 'inhaler', 'piece'
);


-- ===== 2. The medicine list ====================================================

create table public.medicines (
  id            bigint generated always as identity primary key,
  pharmacy_id   bigint not null references public.pharmacies (id),
  name          text not null check (length(trim(name)) between 2 and 120),
  strength      text check (strength is null or length(trim(strength)) between 1 and 60),
  unit          public.medicine_unit not null default 'tablet',
  -- How many units on one card (a strip), and in one pack. Unknown: empty.
  per_card      integer check (per_card is null or per_card between 1 and 1000),
  per_pack      integer check (per_pack is null or per_pack between 1 and 100000),
  status        text not null default 'pending' check (status in ('standard', 'pending')),
  -- pharmacy: added by the owner or pharmacist. staff: added by sales or
  -- the store keeper, pending. starter: from the starter list, not checked yet.
  source        text not null default 'pharmacy' check (source in ('pharmacy', 'staff', 'starter')),
  is_active     boolean not null default true,
  added_by      uuid references public.staff (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  confirmed_by  uuid references public.staff (id),
  confirmed_at  timestamptz
);

create unique index medicines_one_per_strength
  on public.medicines (pharmacy_id, lower(trim(name)), lower(trim(coalesce(strength, ''))));
create index medicines_by_pharmacy on public.medicines (pharmacy_id, lower(name));

create trigger medicines_touch before update on public.medicines
  for each row execute function private.touch_updated_at();
create trigger medicines_activity after insert or update on public.medicines
  for each row execute function private.write_activity();


-- ===== 3. Barcodes =============================================================

create table public.medicine_barcodes (
  id           bigint generated always as identity primary key,
  pharmacy_id  bigint not null references public.pharmacies (id),
  medicine_id  bigint not null references public.medicines (id),
  code         text not null check (code ~ '^[0-9A-Za-z-]{4,64}$'),
  added_by     uuid references public.staff (id),
  created_at   timestamptz not null default now(),
  unique (pharmacy_id, code)
);

create index medicine_barcodes_by_medicine on public.medicine_barcodes (medicine_id);

create trigger medicine_barcodes_activity after insert on public.medicine_barcodes
  for each row execute function private.write_activity();


-- ===== 4. The starter list (StellaXafe's, copied into each new pharmacy) ======
-- Kept in the private area: nobody reads it directly. Names and strengths
-- only; card and pack sizes differ by maker, so the pharmacy fills them in.

create table private.starter_medicines (
  id        bigint generated always as identity primary key,
  name      text not null,
  strength  text,
  unit      public.medicine_unit not null
);

insert into private.starter_medicines (name, strength, unit) values
  ('Paracetamol', '500 mg', 'tablet'),
  ('Paracetamol', '120 mg/5 ml syrup', 'bottle'),
  ('Ibuprofen', '200 mg', 'tablet'),
  ('Ibuprofen', '400 mg', 'tablet'),
  ('Ibuprofen', '100 mg/5 ml suspension', 'bottle'),
  ('Diclofenac', '50 mg', 'tablet'),
  ('Diclofenac', '75 mg/3 ml injection', 'ampoule'),
  ('Aspirin', '75 mg', 'tablet'),
  ('Tramadol', '50 mg', 'capsule'),
  ('Amoxicillin', '250 mg', 'capsule'),
  ('Amoxicillin', '500 mg', 'capsule'),
  ('Amoxicillin', '125 mg/5 ml suspension', 'bottle'),
  ('Amoxicillin and clavulanic acid', '625 mg', 'tablet'),
  ('Amoxicillin and clavulanic acid', '1 g', 'tablet'),
  ('Ampicillin and cloxacillin', '500 mg', 'capsule'),
  ('Ciprofloxacin', '500 mg', 'tablet'),
  ('Levofloxacin', '500 mg', 'tablet'),
  ('Metronidazole', '200 mg', 'tablet'),
  ('Metronidazole', '400 mg', 'tablet'),
  ('Metronidazole', '200 mg/5 ml suspension', 'bottle'),
  ('Azithromycin', '500 mg', 'tablet'),
  ('Erythromycin', '500 mg', 'tablet'),
  ('Cefuroxime', '500 mg', 'tablet'),
  ('Ceftriaxone', '1 g injection', 'vial'),
  ('Doxycycline', '100 mg', 'capsule'),
  ('Co-trimoxazole', '480 mg', 'tablet'),
  ('Nitrofurantoin', '100 mg', 'capsule'),
  ('Fluconazole', '150 mg', 'capsule'),
  ('Clotrimazole', '1% cream', 'tube'),
  ('Clotrimazole', '500 mg', 'pessary'),
  ('Artemether and lumefantrine', '20/120 mg', 'tablet'),
  ('Artemether and lumefantrine', '80/480 mg', 'tablet'),
  ('Artesunate', '60 mg injection', 'vial'),
  ('Dihydroartemisinin and piperaquine', '40/320 mg', 'tablet'),
  ('Sulfadoxine and pyrimethamine', '500/25 mg', 'tablet'),
  ('Albendazole', '400 mg', 'tablet'),
  ('Mebendazole', '100 mg', 'tablet'),
  ('Omeprazole', '20 mg', 'capsule'),
  ('Esomeprazole', '40 mg', 'tablet'),
  ('Ranitidine', '150 mg', 'tablet'),
  ('Magnesium trisilicate', null, 'tablet'),
  ('Antacid', 'suspension', 'bottle'),
  ('Metoclopramide', '10 mg', 'tablet'),
  ('Hyoscine butylbromide', '10 mg', 'tablet'),
  ('Loperamide', '2 mg', 'capsule'),
  ('Oral rehydration salts', null, 'sachet'),
  ('Zinc sulfate', '20 mg', 'tablet'),
  ('Bisacodyl', '5 mg', 'tablet'),
  ('Amlodipine', '5 mg', 'tablet'),
  ('Amlodipine', '10 mg', 'tablet'),
  ('Lisinopril', '10 mg', 'tablet'),
  ('Losartan', '50 mg', 'tablet'),
  ('Nifedipine', '20 mg', 'tablet'),
  ('Hydrochlorothiazide', '25 mg', 'tablet'),
  ('Methyldopa', '250 mg', 'tablet'),
  ('Atenolol', '50 mg', 'tablet'),
  ('Furosemide', '40 mg', 'tablet'),
  ('Atorvastatin', '20 mg', 'tablet'),
  ('Metformin', '500 mg', 'tablet'),
  ('Metformin', '850 mg', 'tablet'),
  ('Glibenclamide', '5 mg', 'tablet'),
  ('Glimepiride', '2 mg', 'tablet'),
  ('Insulin, soluble', '100 IU/ml', 'vial'),
  ('Salbutamol', '4 mg', 'tablet'),
  ('Salbutamol', '100 mcg', 'inhaler'),
  ('Prednisolone', '5 mg', 'tablet'),
  ('Chlorphenamine', '4 mg', 'tablet'),
  ('Loratadine', '10 mg', 'tablet'),
  ('Cetirizine', '10 mg', 'tablet'),
  ('Promethazine', '25 mg', 'tablet'),
  ('Cough syrup', null, 'bottle'),
  ('Folic acid', '5 mg', 'tablet'),
  ('Ferrous sulfate', '200 mg', 'tablet'),
  ('Vitamin B complex', null, 'tablet'),
  ('Vitamin C', '100 mg', 'tablet'),
  ('Multivitamin', 'syrup', 'bottle'),
  ('Calcium and vitamin D', null, 'tablet'),
  ('Diazepam', '5 mg', 'tablet'),
  ('Amitriptyline', '25 mg', 'tablet'),
  ('Carbamazepine', '200 mg', 'tablet'),
  ('Hydrocortisone', '1% cream', 'tube'),
  ('Gentamicin', '80 mg/2 ml injection', 'ampoule'),
  ('Water for injection', '10 ml', 'ampoule'),
  ('Normal saline', '0.9% 500 ml', 'bottle'),
  ('Dextrose', '5% 500 ml', 'bottle'),
  ('Syringe', '5 ml', 'piece'),
  ('Cotton wool', null, 'piece'),
  ('Gauze bandage', null, 'piece'),
  ('Methylated spirit', null, 'bottle'),
  ('Povidone iodine', null, 'bottle');


-- ===== 5. Who may confirm and edit the list ===================================

create function private.can_manage_medicines()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(array['owner', 'pharmacist']::public.staff_role[]);
$$;

revoke execute on function private.can_manage_medicines() from public, anon;
grant  execute on function private.can_manage_medicines() to authenticated;


-- ===== 6. Adding a line ========================================================
-- Answers the line's id. The same name and strength already there (any
-- letter case) answers that line's id instead of adding a second one. A lock
-- on the name makes two taps at the same moment wait for each other.

create function private.add_medicine(
  med_name text, med_strength text, med_unit public.medicine_unit,
  med_per_card integer, med_per_pack integer
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  place      bigint := private.my_pharmacy();
  clean_name text := trim(med_name);
  clean_str  text := nullif(trim(coalesce(med_strength, '')), '');
  found_id   bigint;
  manager    boolean := private.can_manage_medicines();
begin
  if place is null then
    raise exception 'Only staff can add to the medicine list' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('medicine:' || place || ':' || lower(clean_name) || ':' || lower(coalesce(clean_str, ''))));
  select id into found_id from public.medicines
  where pharmacy_id = place
    and lower(trim(name)) = lower(clean_name)
    and lower(trim(coalesce(strength, ''))) = lower(coalesce(clean_str, ''));
  if found_id is not null then
    return found_id;
  end if;
  insert into public.medicines (pharmacy_id, name, strength, unit, per_card, per_pack, status, source, added_by)
  values (
    place, clean_name, clean_str, coalesce(med_unit, 'tablet'), med_per_card, med_per_pack,
    case when manager then 'standard' else 'pending' end,
    case when manager then 'pharmacy' else 'staff' end,
    (select auth.uid())
  )
  returning id into found_id;
  return found_id;
end;
$$;


-- ===== 7. Changing a line (the owner and the pharmacist) =====================

create function private.edit_medicine(
  med_id bigint, med_name text, med_strength text, med_unit public.medicine_unit,
  med_per_card integer, med_per_pack integer, med_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_medicines() then
    raise exception 'Only the owner or the pharmacist can change the medicine list' using errcode = '42501';
  end if;
  update public.medicines
  set name = trim(med_name),
      strength = nullif(trim(coalesce(med_strength, '')), ''),
      unit = med_unit,
      per_card = med_per_card,
      per_pack = med_per_pack,
      is_active = med_active
  where id = med_id and pharmacy_id = private.my_pharmacy();
  if not found then
    raise exception 'That medicine is not on your list' using errcode = 'P0002';
  end if;
end;
$$;


-- ===== 8. Confirming: a pending or starter line becomes checked ==============

create function private.confirm_medicine(med_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_medicines() then
    raise exception 'Only the owner or the pharmacist can confirm' using errcode = '42501';
  end if;
  update public.medicines
  set status = 'standard',
      source = case when source = 'starter' then 'pharmacy' else source end,
      confirmed_by = (select auth.uid()),
      confirmed_at = now()
  where id = med_id and pharmacy_id = private.my_pharmacy() and confirmed_at is null;
end;
$$;


-- ===== 9. Teaching a barcode ===================================================
-- Answers 'taught', or 'already_known' when this pharmacy already has the
-- barcode (on whichever line it was taught to).

create function private.teach_barcode(med_id bigint, barcode text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  place bigint := private.my_pharmacy();
  clean text := trim(barcode);
begin
  if place is null then
    raise exception 'Only staff can teach a barcode' using errcode = '42501';
  end if;
  -- The line must be on this pharmacy's list, and one this person can see.
  if not exists (
    select 1 from public.medicines m
    where m.id = med_id and m.pharmacy_id = place and m.is_active
      and (m.status = 'standard' or m.added_by = (select auth.uid()) or private.can_manage_medicines())
  ) then
    raise exception 'That medicine is not on your list' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('barcode:' || place || ':' || clean));
  if exists (select 1 from public.medicine_barcodes where pharmacy_id = place and code = clean) then
    return 'already_known';
  end if;
  insert into public.medicine_barcodes (pharmacy_id, medicine_id, code, added_by)
  values (place, med_id, clean, (select auth.uid()));
  return 'taught';
end;
$$;


-- ===== 10. A new pharmacy starts with the starter list ========================
-- Replaces the foundation's start_pharmacy: the same steps, then the copy.

create or replace function private.start_pharmacy(pharmacy_name text, owner_email text, owner_name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  insert into public.pharmacies (name) values (trim(pharmacy_name)) returning id into new_id;
  update public.staff_invites set status = 'replaced'
  where email = lower(trim(owner_email)) and status = 'waiting';
  insert into public.staff_invites (pharmacy_id, email, full_name, role)
  values (new_id, lower(trim(owner_email)), trim(owner_name), 'owner');
  insert into public.medicines (pharmacy_id, name, strength, unit, status, source)
  select new_id, s.name, s.strength, s.unit, 'standard', 'starter'
  from private.starter_medicines s
  order by s.id;
  return new_id;
end;
$$;


-- ===== 11. Grants ==============================================================

revoke all on public.medicines, public.medicine_barcodes from anon, authenticated;
revoke all on private.starter_medicines from public, anon, authenticated;
grant select on public.medicines, public.medicine_barcodes to authenticated;

revoke execute on function private.add_medicine(text, text, public.medicine_unit, integer, integer) from public, anon;
revoke execute on function private.edit_medicine(bigint, text, text, public.medicine_unit, integer, integer, boolean) from public, anon;
revoke execute on function private.confirm_medicine(bigint) from public, anon;
revoke execute on function private.teach_barcode(bigint, text) from public, anon;
grant  execute on function private.add_medicine(text, text, public.medicine_unit, integer, integer) to authenticated;
grant  execute on function private.edit_medicine(bigint, text, text, public.medicine_unit, integer, integer, boolean) to authenticated;
grant  execute on function private.confirm_medicine(bigint) to authenticated;
grant  execute on function private.teach_barcode(bigint, text) to authenticated;


-- ===== 12. Row level security (RLS) ==========================================
-- A person sees their own pharmacy's standard lines, their own pending ones,
-- and (the owner and pharmacist) every pending line, to confirm it.

alter table public.medicines enable row level security;
alter table public.medicine_barcodes enable row level security;

create policy medicines_read on public.medicines
  for select to authenticated
  using (
    pharmacy_id = (select private.my_pharmacy())
    and (status = 'standard' or added_by = (select auth.uid()) or (select private.can_manage_medicines()))
  );

create policy medicine_barcodes_read on public.medicine_barcodes
  for select to authenticated
  using (pharmacy_id = (select private.my_pharmacy()));


-- ===== 13. The public doors ===================================================

create function public.add_medicine(
  med_name text, med_strength text, med_unit public.medicine_unit,
  med_per_card integer, med_per_pack integer
)
returns bigint language sql security invoker set search_path = ''
as $$ select private.add_medicine(med_name, med_strength, med_unit, med_per_card, med_per_pack); $$;

create function public.edit_medicine(
  med_id bigint, med_name text, med_strength text, med_unit public.medicine_unit,
  med_per_card integer, med_per_pack integer, med_active boolean
)
returns void language sql security invoker set search_path = ''
as $$ select private.edit_medicine(med_id, med_name, med_strength, med_unit, med_per_card, med_per_pack, med_active); $$;

create function public.confirm_medicine(med_id bigint)
returns void language sql security invoker set search_path = ''
as $$ select private.confirm_medicine(med_id); $$;

create function public.teach_barcode(med_id bigint, barcode text)
returns text language sql security invoker set search_path = ''
as $$ select private.teach_barcode(med_id, barcode); $$;

revoke execute on function public.add_medicine(text, text, public.medicine_unit, integer, integer) from public, anon;
revoke execute on function public.edit_medicine(bigint, text, text, public.medicine_unit, integer, integer, boolean) from public, anon;
revoke execute on function public.confirm_medicine(bigint) from public, anon;
revoke execute on function public.teach_barcode(bigint, text) from public, anon;
grant  execute on function public.add_medicine(text, text, public.medicine_unit, integer, integer) to authenticated;
grant  execute on function public.edit_medicine(bigint, text, text, public.medicine_unit, integer, integer, boolean) to authenticated;
grant  execute on function public.confirm_medicine(bigint) to authenticated;
grant  execute on function public.teach_barcode(bigint, text) to authenticated;
