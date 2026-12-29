-- =============================================================================
-- 007_big_medicine_list.sql: tests for the big list (request 374).
--
-- What this proves: the list is big and clean; staff find a line by its name,
-- a later word or what is in it; a line goes on the pharmacy's own list once,
-- with its pack size, marked "Not checked"; one pharmacy's list never changes
-- another's; nobody signed out, and no place without medicines, can use it;
-- nobody reads or changes the big list directly.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (971, 'Test Pharmacy A', 'pharmacy'), (972, 'Test Pharmacy B', 'pharmacy'),
  (973, 'Test Laboratory', 'laboratory');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1', 'admin-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007a2', 'sales-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007b1', 'admin-b@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007c1', 'admin-c@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000007a1', 971, 'Admin A', 'admin-a@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000007a2', 971, 'Sales A', 'sales-a@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000007b1', 972, 'Admin B', 'admin-b@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000007c1', 973, 'Admin C', 'admin-c@test.pharmacy', 'admin');
insert into private.medicine_catalogue (name, ingredient, strength, unit, kind, per_card, per_pack) values
  ('Zzqtest Forte', 'Zzqingredient', '500 mg', 'tablet', 'medicine', 10, 100),
  ('Brand Zzqtest', null, '250 mg', 'tablet', 'medicine', null, null),
  ('Otherword', 'Zzqtest acid', '1%', 'tube', 'medicine', null, null),
  ('Zzqtest gloves', null, null, 'pack', 'supply', null, null);


-- ===== 1. The list is big, and clean =====
do $$
declare
  lines integer;
  dirty integer;
begin
  select count(*) into lines from private.medicine_catalogue;
  select count(*) into dirty from private.medicine_catalogue
  where name ~ '[#*$@_]' or name ~* 'fowl|poultry|bovine' or name ~ '&#';
  if lines < 9000 or dirty > 0 then
    raise exception 'FAIL 1: % lines, % not clean', lines, dirty;
  end if;
end $$;
\echo 'PASS 1: over 9,000 lines, with no stray marks and no animal medicines'


-- ===== 2. Found by name, by a later word, by what is in it =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a2"}', true);
set local role authenticated;
do $$
declare
  found text[];
begin
  select array_agg(s.name) into found from public.search_catalogue('zzqtest') s;
  if found is distinct from array['Zzqtest Forte', 'Brand Zzqtest', 'Otherword'] then
    raise exception 'FAIL 2: found %', found;
  end if;
  if (select count(*) from public.search_catalogue('zzqtest', 'supply')) <> 1 then
    raise exception 'FAIL 2: supplies are mixed up';
  end if;
  if exists (select 1 from public.search_catalogue('z'))
     or exists (select 1 from public.search_catalogue('%%')) then
    raise exception 'FAIL 2: one letter, or a sign, listed everything';
  end if;
  if (select count(*) from public.search_catalogue('pa')) > 40 then
    raise exception 'FAIL 2: too many answers at once';
  end if;
end $$;
\echo 'PASS 2: the right lines, in the right order'


-- ===== 3. On the own list once, with its pack, not checked =====
do $$
declare
  line_id bigint := (select s.id from public.search_catalogue('zzqtest forte') s);
  first_id bigint := public.add_from_catalogue(line_id);
  again bigint := public.add_from_catalogue(line_id);
begin
  if first_id is null or first_id <> again then
    raise exception 'FAIL 3: two taps made two lines';
  end if;
  if not exists (
    select 1 from public.medicines m
    where m.id = first_id and m.place_id = 971 and m.per_card = 10 and m.per_pack = 100
      and m.ingredient = 'Zzqingredient' and m.status = 'standard' and m.source = 'starter'
      and m.confirmed_at is null and m.added_by = auth.uid()
  ) then
    raise exception 'FAIL 3: the line came across wrong';
  end if;
  if exists (select 1 from public.search_catalogue('zzqtest forte')) then
    raise exception 'FAIL 3: a line already on the list is still offered';
  end if;
end $$;
reset role;
\echo 'PASS 3: a line is added once, whole, and no longer offered'


-- ===== 4. The other pharmacy's list has not changed =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b1"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.medicines where name = 'Zzqtest Forte')
     or not exists (select 1 from public.search_catalogue('zzqtest forte')) then
    raise exception 'FAIL 4: pharmacy A changed pharmacy B';
  end if;
end $$;
reset role;
\echo 'PASS 4: each pharmacy has its own list'


-- ===== 5. Who is refused =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007c1"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.search_catalogue('paracetamol');
    raise exception 'FAIL 5: a laboratory searched the medicines';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.add_from_catalogue(1);
    raise exception 'FAIL 5: a laboratory added a medicine';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.medicine_catalogue;
    raise exception 'FAIL 5: the big list was read directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
begin
  begin
    perform public.search_catalogue('paracetamol');
    raise exception 'FAIL 5: somebody signed out searched';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.add_from_catalogue(1);
    raise exception 'FAIL 5: somebody signed out added';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 5: signed out people and places without medicines are refused'


-- ===== 6. Prescription only: marked by itself, on every way in =====
do $$
declare
  wrong text;
  place bigint := private.new_place('Test Pharmacy D', 'pharmacy');
begin
  -- The starter list of a new pharmacy, checked against what everybody knows.
  select string_agg(m.name || ' ' || m.unit, ', ') into wrong from public.medicines m
  where m.place_id = place
    and (
      (m.name in ('Tramadol', 'Codeine', 'Diazepam', 'Morphine', 'Amoxicillin', 'Benylin with codeine')
        and not m.prescription_only)
      or (m.name in ('Paracetamol', 'Vitamin C', 'Panadol', 'Oral rehydration salts', 'Honey')
        and m.unit not in ('ampoule', 'vial') and m.prescription_only)
      or (m.kind = 'supply' and m.prescription_only)
    );
  if wrong is not null then raise exception 'FAIL 6: wrong mark on %', wrong; end if;
end $$;
update private.medicine_catalogue set prescription_only = true where name = 'Zzqtest Forte';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b1"}', true);
set local role authenticated;
do $$
declare
  added bigint;
begin
  if not (select s.prescription_only from public.search_catalogue('zzqtest forte') s) then
    raise exception 'FAIL 6: the search does not say it';
  end if;
  added := public.add_from_catalogue((select s.id from public.search_catalogue('zzqtest forte') s));
  if not (select prescription_only from public.medicines where id = added) then
    raise exception 'FAIL 6: lost when added from the big list';
  end if;
  -- Typed by hand, a strength the big list does not have.
  added := public.add_medicine('zzqtest forte', '9 mg', 'tablet', null, null);
  if not (select prescription_only from public.medicines where id = added) then
    raise exception 'FAIL 6: a typed line has no mark';
  end if;
end $$;
reset role;
\echo 'PASS 6: prescription only is marked by itself, and only where it belongs'

rollback;
