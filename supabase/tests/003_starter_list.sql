-- =============================================================================
-- 003_starter_list.sql: tests for the starter list and supplies (request 306).
--
-- What this proves: the starter list holds over 1,000 lines with supplies
-- among them; a new pharmacy gets every line with its medicine or supply
-- mark; a supply added by the pharmacist stays a supply, also after a change
-- that does not name it; a mark that is neither is refused.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.pharmacies (id, name) overriding system value values (931, 'Test Pharmacy S');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000003a2', 'pharmacist-s@test.pharmacy');
insert into public.staff (id, pharmacy_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000003a2', 931, 'Pharmacist S', 'pharmacist-s@test.pharmacy', 'pharmacist');


-- ===== 1. The list is long, and has supplies ==================================
do $$
declare
  lines integer;
  supplies integer;
  names integer;
begin
  select count(*), count(*) filter (where kind = 'supply'), count(distinct lower(name))
  into lines, supplies, names from private.starter_medicines;
  if lines < 1000 or supplies < 150 or names < 700 then
    raise exception 'FAIL 1: % lines, % supplies, % names', lines, supplies, names;
  end if;
end $$;
\echo 'PASS 1: the starter list has over 1,000 lines, with supplies'


-- ===== 2. A new pharmacy gets every line with its mark ========================
set local role service_role;
select private.start_pharmacy('Test Pharmacy T', 'owner-t@test.pharmacy', 'Owner T') as new_place \gset
reset role;
do $$
declare
  missing integer;
begin
  select count(*) into missing
  from private.starter_medicines s
  where not exists (
    select 1 from public.medicines m
    where m.pharmacy_id = (select id from public.pharmacies where name = 'Test Pharmacy T')
      and m.name = s.name and m.strength is not distinct from s.strength
      and m.unit = s.unit and m.kind = s.kind and m.source = 'starter'
  );
  if missing <> 0 then
    raise exception 'FAIL 2: % starter lines missing or without their mark', missing;
  end if;
end $$;
\echo 'PASS 2: a new pharmacy gets every line, medicine or supply'


-- ===== 3. A supply stays a supply =============================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a2"}', true);
set local role authenticated;
select public.add_medicine('Made Up Gloves', '7.5', 'pair', null, 50, 'supply') as gloves \gset
select public.edit_medicine(:gloves, 'Made Up Gloves', '7.5', 'pair', null, 100, true);
reset role;
do $$
begin
  if (select kind from public.medicines where name = 'Made Up Gloves') <> 'supply' then
    raise exception 'FAIL 3: the gloves are no longer a supply';
  end if;
end $$;
\echo 'PASS 3: a supply stays a supply after a change'


-- ===== 4. A mark that is neither is refused ==================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a2"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.add_medicine('Made Up Thing', null, 'piece', null, null, 'toy');
    raise exception 'FAIL 4: a line marked toy was saved';
  exception when check_violation then null;
  end;
end $$;
reset role;
\echo 'PASS 4: a mark that is neither medicine nor supply is refused'

rollback;
