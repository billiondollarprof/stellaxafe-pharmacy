-- =============================================================================
-- 002_medicines.sql: tests for the medicine list and its barcodes.
--
-- What this proves: a new pharmacy starts with the starter list; the owner
-- and pharmacist add standard lines, sales and the store keeper add pending
-- ones that only they and the confirmers see; the same medicine is never
-- listed twice; only the owner and pharmacist edit and confirm; a barcode is
-- taught once per pharmacy; one pharmacy can never see, change or teach on
-- another's list; nobody signed out touches anything; the log is written.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

-- Two made up pharmacies. A: owner, pharmacist, sales, store keeper. B: owner.
insert into public.pharmacies (id, name) overriding system value values
  (911, 'Test Pharmacy A'), (912, 'Test Pharmacy B');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002a1', 'owner-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000002a2', 'pharmacist-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000002a3', 'sales-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000002a4', 'keeper-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000002b1', 'owner-b@test.pharmacy');
insert into public.staff (id, pharmacy_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000002a1', 911, 'Owner A', 'owner-a@test.pharmacy', 'owner'),
  ('00000000-0000-0000-0000-0000000002a2', 911, 'Pharmacist A', 'pharmacist-a@test.pharmacy', 'pharmacist'),
  ('00000000-0000-0000-0000-0000000002a3', 911, 'Sales A', 'sales-a@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000002a4', 911, 'Keeper A', 'keeper-a@test.pharmacy', 'store_keeper'),
  ('00000000-0000-0000-0000-0000000002b1', 912, 'Owner B', 'owner-b@test.pharmacy', 'owner');


-- ===== 1. A new pharmacy starts with the starter list ========================
set local role service_role;
select private.start_pharmacy('Test Pharmacy C', 'owner-c@test.pharmacy', 'Owner C') as new_place \gset
reset role;
do $$
declare
  copied integer;
  starter integer;
begin
  select count(*) into starter from private.starter_medicines;
  select count(*) into copied from public.medicines
  where pharmacy_id = (select id from public.pharmacies where name = 'Test Pharmacy C')
    and source = 'starter' and status = 'standard' and confirmed_at is null;
  if starter < 50 or copied <> starter then
    raise exception 'FAIL 1: the new pharmacy got % of % starter lines', copied, starter;
  end if;
end $$;
\echo 'PASS 1: a new pharmacy starts with the starter list'


-- ===== 2. The pharmacist adds standard; sales adds pending ===================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2"}', true);
set local role authenticated;
select public.add_medicine('Amoxicillin', '500 mg', 'capsule', 10, 100) as amox \gset
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a3"}', true);
set local role authenticated;
select public.add_medicine('Made Up Syrup', '100 ml', 'bottle', null, null) as syrup \gset
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a4"}', true);
set local role authenticated;
select public.add_medicine('Keeper Cream', '30 g', 'tube', null, null) as cream \gset
reset role;
do $$
begin
  if (select status from public.medicines where name = 'Amoxicillin' and pharmacy_id = 911) <> 'standard' then
    raise exception 'FAIL 2: the pharmacist''s line is not standard';
  end if;
  if (select status from public.medicines where name = 'Made Up Syrup') <> 'pending'
     or (select status from public.medicines where name = 'Keeper Cream') <> 'pending' then
    raise exception 'FAIL 2: a line from sales or the store keeper is not pending';
  end if;
  if (select per_card from public.medicines where name = 'Amoxicillin' and pharmacy_id = 911) <> 10 then
    raise exception 'FAIL 2: the card size was not kept';
  end if;
end $$;
-- The store keeper does not see the sales person's pending line, and the
-- other way round; the pharmacist sees both.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a4"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.medicines where name = 'Made Up Syrup') then
    raise exception 'FAIL 2: the store keeper sees another person''s pending line';
  end if;
  if not exists (select 1 from public.medicines where name = 'Keeper Cream') then
    raise exception 'FAIL 2: the store keeper cannot see their own pending line';
  end if;
  if not exists (select 1 from public.medicines where name = 'Amoxicillin') then
    raise exception 'FAIL 2: the store keeper cannot see a standard line';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.medicines where name in ('Made Up Syrup', 'Keeper Cream')) <> 2 then
    raise exception 'FAIL 2: the pharmacist does not see the pending lines';
  end if;
end $$;
reset role;
\echo 'PASS 2: the pharmacist adds standard lines; sales and the store keeper add pending ones'


-- ===== 3. The same medicine is never listed twice ============================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1"}', true);
set local role authenticated;
do $$
declare
  first_id  bigint;
  second_id bigint;
begin
  select id into first_id from public.medicines where name = 'Amoxicillin' and strength = '500 mg';
  second_id := public.add_medicine(' amoxicillin ', '500 MG', 'capsule', null, null);
  if second_id <> first_id then
    raise exception 'FAIL 3: the same medicine was added twice';
  end if;
  if (select count(*) from public.medicines where lower(name) = 'amoxicillin' and lower(strength) = '500 mg') <> 1 then
    raise exception 'FAIL 3: two lines for one medicine';
  end if;
end $$;
reset role;
\echo 'PASS 3: the same name and strength is one line'


-- ===== 4. Only the owner and the pharmacist edit and confirm =================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a3"}', true);
set local role authenticated;
do $$
declare
  syrup bigint := (select id from public.medicines where name = 'Made Up Syrup');
begin
  begin
    perform public.confirm_medicine(syrup);
    raise exception 'FAIL 4: sales confirmed a line';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.edit_medicine(syrup, 'Renamed', null, 'bottle', null, null, true);
    raise exception 'FAIL 4: sales changed a line';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.medicines set status = 'standard' where id = syrup;
    raise exception 'FAIL 4: sales wrote to the table directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.medicines (pharmacy_id, name, status) values (911, 'Direct', 'standard');
    raise exception 'FAIL 4: a line was added without the function';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2"}', true);
set local role authenticated;
do $$
declare
  syrup bigint := (select id from public.medicines where name = 'Made Up Syrup');
  amox  bigint := (select id from public.medicines where name = 'Amoxicillin' and pharmacy_id = 911);
begin
  perform public.confirm_medicine(syrup);
  perform public.edit_medicine(amox, 'Amoxicillin', '500 mg', 'capsule', 10, 200, false);
  if (select status from public.medicines where id = syrup) <> 'standard' then
    raise exception 'FAIL 4: the pharmacist could not confirm';
  end if;
  if (select per_pack from public.medicines where id = amox) <> 200
     or (select is_active from public.medicines where id = amox) then
    raise exception 'FAIL 4: the pharmacist could not change or switch off a line';
  end if;
  perform public.edit_medicine(amox, 'Amoxicillin', '500 mg', 'capsule', 10, 200, true);
end $$;
reset role;
-- Once confirmed, the store keeper sees the sales person's line too.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a4"}', true);
set local role authenticated;
do $$
begin
  if not exists (select 1 from public.medicines where name = 'Made Up Syrup') then
    raise exception 'FAIL 4: a confirmed line is not seen by everybody';
  end if;
end $$;
reset role;
\echo 'PASS 4: only the owner and pharmacist edit and confirm; a confirmed line is for everybody'


-- ===== 5. A barcode is taught once per pharmacy ==============================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a3"}', true);
set local role authenticated;
do $$
declare
  amox bigint := (select id from public.medicines where name = 'Amoxicillin');
begin
  if public.teach_barcode(amox, '6151100000123') <> 'taught' then
    raise exception 'FAIL 5: sales could not teach a barcode';
  end if;
  if public.teach_barcode(amox, '6151100000123') <> 'already_known' then
    raise exception 'FAIL 5: the same barcode was taught twice';
  end if;
  if (select medicine_id from public.medicine_barcodes where code = '6151100000123') <> amox then
    raise exception 'FAIL 5: the barcode does not find the medicine';
  end if;
  begin
    perform public.teach_barcode(amox, 'bad code!');
    raise exception 'FAIL 5: a barcode with odd characters was kept';
  exception when check_violation then null;
  end;
end $$;
reset role;
\echo 'PASS 5: a barcode is taught once and then finds the medicine'


-- ===== 6. Pharmacy B never sees or touches A's list ==========================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002b1"}', true);
set local role authenticated;
do $$
declare
  a_line bigint;
begin
  if exists (select 1 from public.medicines where pharmacy_id = 911)
     or exists (select 1 from public.medicine_barcodes where pharmacy_id = 911) then
    raise exception 'FAIL 6: pharmacy B sees A''s list';
  end if;
  reset role;
  select id into a_line from public.medicines where name = 'Amoxicillin' and pharmacy_id = 911;
  set local role authenticated;
  begin
    perform public.edit_medicine(a_line, 'Taken', null, 'tablet', null, null, false);
    raise exception 'FAIL 6: pharmacy B changed A''s line';
  exception when no_data_found then null;
  end;
  begin
    perform public.teach_barcode(a_line, '1234567890');
    raise exception 'FAIL 6: pharmacy B taught a barcode to A''s line';
  exception when no_data_found then null;
  end;
  perform public.confirm_medicine(a_line);
  -- B can list the same medicine and teach the same barcode for itself.
  if public.teach_barcode(public.add_medicine('Amoxicillin', '500 mg', 'capsule', null, null), '6151100000123') <> 'taught' then
    raise exception 'FAIL 6: pharmacy B could not use the same barcode for its own line';
  end if;
end $$;
reset role;
do $$
begin
  if (select name from public.medicines where name = 'Amoxicillin' and pharmacy_id = 911) <> 'Amoxicillin'
     or (select confirmed_by from public.medicines where name = 'Amoxicillin' and pharmacy_id = 911) is not null then
    raise exception 'FAIL 6: A''s line was changed by pharmacy B';
  end if;
end $$;
\echo 'PASS 6: pharmacy B never sees, changes or teaches on A''s list'


-- ===== 7. Nobody signed out touches the list =================================
set local role anon;
do $$
begin
  begin
    perform 1 from public.medicines;
    raise exception 'FAIL 7: anon read the medicine list';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.add_medicine('X', null, 'tablet', null, null);
    raise exception 'FAIL 7: anon added a medicine';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.teach_barcode(1, '1234567890');
    raise exception 'FAIL 7: anon taught a barcode';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 7: nobody signed out can read or change the list'


-- ===== 8. The log is written ==================================================
do $$
begin
  if not exists (
    select 1 from public.activity_log
    where pharmacy_id = 911 and table_name = 'medicines' and action = 'insert'
      and actor_id = '00000000-0000-0000-0000-0000000002a2'
  ) or not exists (
    select 1 from public.activity_log
    where pharmacy_id = 911 and table_name = 'medicine_barcodes'
  ) then
    raise exception 'FAIL 8: adding a medicine or a barcode was not logged';
  end if;
end $$;
\echo 'PASS 8: adding a medicine and a barcode is logged'

rollback;
