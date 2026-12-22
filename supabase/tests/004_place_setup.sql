-- =============================================================================
-- 004_place_setup.sql: tests for opening a place with a setup code.
--
-- What this proves: only StellaXafe makes a code; the door refuses without
-- the Worker's secret; a code belongs to the first email that uses it, for 24
-- hours, once; wrong tries are stopped; a stranger still cannot make an
-- account; the person who sets up is the admin; what the place is cannot be
-- changed; a laboratory cannot touch medicines or hold a pharmacist; a place
-- keeps one admin; a removed person can open another place and the old one
-- keeps their name.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

-- The Worker's secret, made up for this test.
select vault.create_secret('made-up-app-server-secret-0123456789', 'app_server_secret');

-- A helper: hand in a code the way the Worker does, as anon.
create function pg_temp.hand_in(code text, email text, visitor text default 'v1')
returns text language plpgsql as $$
declare answer text;
begin
  set local role anon;
  answer := public.open_setup_code('made-up-app-server-secret-0123456789', code, email, 'Made Up Person', visitor);
  reset role;
  return answer;
end $$;


-- ===== 1. Only StellaXafe makes and cancels codes ============================
insert into public.places (id, name) overriding system value values (941, 'Test Pharmacy E');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004e1', 'admin-e@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000004e2', 'stella@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000004e1', 941, 'Admin E', 'admin-e@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000004e2', 941, 'Stella Person', 'stella@test.pharmacy', 'admin');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e1"}', true);
set local role authenticated;
do $$
begin
  begin
    perform private.make_setup_code('Sneaky place');
    raise exception 'FAIL 1: a signed in admin made a code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.cancel_setup_code('SX-AAAA-AAAA');
    raise exception 'FAIL 1: a signed in admin cancelled a code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.new_place('Sneaky', 'hospital');
    raise exception 'FAIL 1: a signed in admin made a place';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.setup_codes;
    raise exception 'FAIL 1: a signed in admin read the codes';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role service_role;
select private.make_setup_code('Test One', 'pharmacy') as code1 \gset
select private.make_setup_code('Test Two') as code2 \gset
select private.make_setup_code('Test Three') as code3 \gset
do $$
begin
  begin
    perform private.make_setup_code('Too early', 'laboratory');
    raise exception 'FAIL 1: a code was made for a kind that is not built';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;
select set_config('test.code1', :'code1', true), set_config('test.code2', :'code2', true),
       set_config('test.code3', :'code3', true);
do $$
begin
  if current_setting('test.code1') !~ '^SX-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$' then
    raise exception 'FAIL 1: the code has the wrong shape';
  end if;
  if exists (select 1 from private.setup_codes c
             where to_jsonb(c)::text like '%' || right(current_setting('test.code1'), 9) || '%') then
    raise exception 'FAIL 1: the code itself is kept in the database';
  end if;
end $$;
\echo 'PASS 1: only StellaXafe makes a code, and the code itself is never kept'


-- ===== 2. The door needs the Worker's secret =================================
set local role anon;
do $$
begin
  begin
    perform public.open_setup_code('not-the-secret-not-the-secret-not-it', current_setting('test.code1'), 'a@test.pharmacy', 'Made Up', 'v');
    raise exception 'FAIL 2: the door opened with a wrong secret';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.open_setup_code(null, current_setting('test.code1'), 'a@test.pharmacy', 'Made Up', 'v');
    raise exception 'FAIL 2: the door opened with no secret';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 2: the door refuses without the Worker''s secret'


-- ===== 3. A code belongs to its first email, and wrong tries are stopped =====
do $$
declare first_end timestamptz;
begin
  if pg_temp.hand_in('SX-WRNG-CDDD', 'new@test.pharmacy') <> 'not_right' then
    raise exception 'FAIL 3: a wrong code was not refused';
  end if;
  if pg_temp.hand_in(' ' || lower(current_setting('test.code1')) || ' ', 'New@Test.Pharmacy') <> 'ok' then
    raise exception 'FAIL 3: a right code was refused (small letters and spaces are fine)';
  end if;
  select expires_at into first_end from private.setup_codes where used_email = 'new@test.pharmacy';
  if first_end is distinct from now() + interval '24 hours' then
    raise exception 'FAIL 3: the code does not last 24 hours';
  end if;
  if pg_temp.hand_in(current_setting('test.code1'), 'other@test.pharmacy') <> 'used' then
    raise exception 'FAIL 3: a second person used the same code';
  end if;
  if pg_temp.hand_in(current_setting('test.code2'), 'admin-e@test.pharmacy') <> 'has_place' then
    raise exception 'FAIL 3: somebody who works in a place opened a code';
  end if;
  -- The same person again: fine, and the 24 hours do not start again.
  update private.setup_codes set used_at = used_at - interval '5 hours', expires_at = expires_at - interval '5 hours'
  where used_email = 'new@test.pharmacy';
  if pg_temp.hand_in(current_setting('test.code1'), 'new@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 3: the same person could not carry on';
  end if;
  if (select expires_at from private.setup_codes where used_email = 'new@test.pharmacy') <> first_end - interval '5 hours' then
    raise exception 'FAIL 3: using the code again made it last longer';
  end if;
  -- 10 wrong tries from one visitor, then even a right code waits.
  for i in 1..10 loop
    perform pg_temp.hand_in('SX-WRNG-CDDD', 'x@test.pharmacy', 'guesser');
  end loop;
  if pg_temp.hand_in(current_setting('test.code2'), 'x@test.pharmacy', 'guesser') <> 'wait' then
    raise exception 'FAIL 3: a guesser was not stopped after 10 tries';
  end if;
  if pg_temp.hand_in('SX-WRNG-CDDD', 'x@test.pharmacy', 'somebody else') <> 'not_right' then
    raise exception 'FAIL 3: one guesser stopped everybody';
  end if;
  insert into private.setup_wrong_tries (visitor) select 'many-' || i from generate_series(1, 200) i;
  if pg_temp.hand_in(current_setting('test.code2'), 'x@test.pharmacy', 'fresh visitor') <> 'wait' then
    raise exception 'FAIL 3: 200 wrong tries from many visitors were not stopped';
  end if;
  delete from private.setup_wrong_tries;
end $$;
\echo 'PASS 3: a code belongs to its first email for 24 hours, and guessing is stopped'


-- ===== 4. Who may make a sign in account =====================================
-- On a real Supabase nobody may act as its sign in service, so there the
-- question the trigger asks is checked instead, and the trigger itself is
-- used for real by scripts/e2e-signin.mjs (a stranger, then Admin A).
do $$
begin
  if private.has_open_setup('stranger@test.pharmacy') or not private.has_open_setup('New@test.pharmacy') then
    raise exception 'FAIL 4: the wrong person may make an account';
  end if;
  if not pg_has_role(current_user, 'supabase_auth_admin', 'SET') then
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004f1', 'new@test.pharmacy');
    return;
  end if;
  set local role supabase_auth_admin;
  begin
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004f9', 'stranger@test.pharmacy');
    raise exception 'FAIL 4: a stranger made an account';
  exception when insufficient_privilege then null;
  end;
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004f1', 'new@test.pharmacy');
  reset role;
end $$;
\echo 'PASS 4: the person with a code can make an account, a stranger cannot'


-- ===== 5. Setting up makes the place, once, with this person as admin ========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004f1"}', true);
set local role authenticated;
do $$
begin
  if public.my_setup() ->> 'only_kind' is distinct from 'pharmacy'
     or public.my_setup() -> 'open_kinds' <> '["pharmacy"]'::jsonb then
    raise exception 'FAIL 5: my_setup says the wrong thing';
  end if;
  if public.finish_setup('Wrong Kind', 'hospital') <> 'kind_not_paid' then
    raise exception 'FAIL 5: a kind that was not paid for was opened';
  end if;
  if public.finish_setup('Made Up Pharmacy', 'pharmacy', 'Delta', '08000000000') <> 'done' then
    raise exception 'FAIL 5: the place was not opened';
  end if;
  if public.finish_setup('Made Up Pharmacy', 'pharmacy') <> 'done' then
    raise exception 'FAIL 5: a second tap was not answered done';
  end if;
  if (select count(*) from public.places) <> 1
     or (select name || kind || state from public.places) <> 'Made Up PharmacypharmacyDelta' then
    raise exception 'FAIL 5: the place is wrong';
  end if;
  if not exists (select 1 from public.staff where id = (select auth.uid()) and can_admin
                 and full_name = 'Made Up Person' and is_active) then
    raise exception 'FAIL 5: the person is not the admin';
  end if;
  if public.my_setup() is not null then
    raise exception 'FAIL 5: the setup is still open after it finished';
  end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.places where name = 'Made Up Pharmacy') <> 1 then
    raise exception 'FAIL 5: two taps made two places';
  end if;
  if (select count(*) from public.medicines m join public.places p on p.id = m.place_id where p.name = 'Made Up Pharmacy')
     <> (select count(*) from private.starter_medicines) then
    raise exception 'FAIL 5: the starter list is missing';
  end if;
  if pg_temp.hand_in(current_setting('test.code1'), 'other@test.pharmacy') <> 'used'
     or pg_temp.hand_in(current_setting('test.code1'), 'new@test.pharmacy') <> 'used' then
    raise exception 'FAIL 5: a finished code was used again';
  end if;
  if private.cancel_setup_code(current_setting('test.code1')) <> 'already_open' then
    raise exception 'FAIL 5: the code of an open place was cancelled';
  end if;
end $$;
\echo 'PASS 5: setting up makes one place, with its admin and its starter list'


-- ===== 6. No code, a late code or a cancelled code opens nothing =============
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004f2', 'late@test.pharmacy');
do $$
begin
  if pg_temp.hand_in(current_setting('test.code2'), 'late@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 6: the code was refused';
  end if;
  update private.setup_codes set used_at = now() - interval '25 hours', expires_at = now() - interval '1 hour'
  where used_email = 'late@test.pharmacy';
  if pg_temp.hand_in(current_setting('test.code2'), 'late@test.pharmacy') <> 'used' then
    raise exception 'FAIL 6: a code worked after 24 hours';
  end if;
  if private.has_open_setup('late@test.pharmacy') then
    raise exception 'FAIL 6: a late code still lets an account be made';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004f2"}', true);
set local role authenticated;
do $$
begin
  if public.my_setup() is not null or public.finish_setup('Late Place', 'pharmacy') <> 'not_open' then
    raise exception 'FAIL 6: a place was opened after 24 hours';
  end if;
end $$;
reset role;
do $$
begin
  if pg_temp.hand_in(current_setting('test.code3'), 'late@test.pharmacy') <> 'ok'
     or private.cancel_setup_code(current_setting('test.code3')) <> 'cancelled'
     or pg_temp.hand_in(current_setting('test.code3'), 'late@test.pharmacy') <> 'not_right' then
    raise exception 'FAIL 6: cancelling a code did not work';
  end if;
end $$;
set local role authenticated;
do $$
begin
  if public.finish_setup('Cancelled Place', 'pharmacy') <> 'not_open' then
    raise exception 'FAIL 6: a cancelled code opened a place';
  end if;
end $$;
reset role;
-- A code with no kind on it still opens only what is built.
set local role service_role;
select private.make_setup_code('Test Four') as code4 \gset
reset role;
select set_config('test.code4', :'code4', true);
do $$ begin
  if pg_temp.hand_in(current_setting('test.code4'), 'late@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 6: the code was refused';
  end if;
end $$;
set local role authenticated;
do $$
begin
  if public.finish_setup('Early Hospital', 'hospital') <> 'kind_not_open' then
    raise exception 'FAIL 6: a hospital was opened before it is built';
  end if;
end $$;
reset role;
\echo 'PASS 6: a late, cancelled or missing code opens nothing'


-- ===== 7. What the place is cannot be changed from the app ===================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e1"}', true);
set local role authenticated;
do $$
begin
  begin
    update public.places set kind = 'hospital' where id = 941;
    raise exception 'FAIL 7: the admin turned a pharmacy into a hospital';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 7: an admin cannot change what the place is'


-- ===== 8. Each kind has only its own parts ===================================
do $$
declare wanted text; got text;
begin
  wanted := 'pharmacy:medicines clinic_pharmacy:medicines,doctors laboratory:laboratory '
         || 'clinic_laboratory:laboratory,doctors hospital:medicines,laboratory,doctors,wards';
  select string_agg(k || ':' || parts, ' ' order by k) into got from (
    select k, string_agg(part, ',' order by n) parts
    from unnest(enum_range(null::public.place_kind)) k,
         unnest(array['medicines', 'laboratory', 'doctors', 'wards', 'anything']) with ordinality p(part, n)
    where private.kind_has(k, part) group by k) each_kind;
  if got <> wanted then raise exception 'FAIL 8: the parts are %', got; end if;
end $$;

-- A laboratory, with a medicine forced in from the time it was a pharmacy.
insert into public.places (id, name) overriding system value values (942, 'Test Laboratory');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004d1', 'admin-l@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000004d1', 942, 'Admin L', 'admin-l@test.pharmacy', 'admin');
insert into public.medicines (place_id, name, unit, status) values (942, 'Made Up Tablet', 'tablet', 'standard');
insert into public.medicine_barcodes (place_id, medicine_id, code)
select 942, id, '61511999' from public.medicines where place_id = 942;
update public.places set kind = 'laboratory' where id = 942;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004d1"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.medicines) <> 0 or (select count(*) from public.medicine_barcodes) <> 0 then
    raise exception 'FAIL 8: a laboratory read a medicine or a barcode';
  end if;
  begin
    perform public.add_medicine('Made Up Syrup', null, 'bottle', null, null);
    raise exception 'FAIL 8: a laboratory added a medicine';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.edit_medicine(1, 'Made Up', null, 'tablet', null, null, true);
    raise exception 'FAIL 8: a laboratory managed the medicine list';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.invite_staff('pharm@test.pharmacy', 'Pharm Person', 'pharmacist');
    raise exception 'FAIL 8: a laboratory invited a pharmacist';
  exception when invalid_parameter_value then null;
  end;
  if public.invite_staff('second@test.pharmacy', 'Second Admin', 'admin') <> 'invited' then
    raise exception 'FAIL 8: a laboratory could not invite an admin';
  end if;
end $$;
reset role;
do $$
begin
  begin
    insert into public.medicine_barcodes (place_id, medicine_id, code)
    select 942, id, '61511998' from public.medicines where place_id = 942;
    raise exception 'FAIL 8: a barcode was written in a laboratory';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004d2', 'sales-l@test.pharmacy');
    insert into public.staff (id, place_id, full_name, email, role) values
      ('00000000-0000-0000-0000-0000000004d2', 942, 'Sales L', 'sales-l@test.pharmacy', 'sales');
    raise exception 'FAIL 8: a laboratory has a sales person';
  exception when invalid_parameter_value then null;
  end;
end $$;
\echo 'PASS 8: a laboratory cannot touch medicines or hold a pharmacist'


-- ===== 9. The admin removes the StellaXafe person; one admin always stays ====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e1"}', true);
set local role authenticated;
select public.set_my_pin('1111');
do $$
begin
  if public.change_staff_access('00000000-0000-0000-0000-0000000004e2', 'revoke', '1111') <> 'done' then
    raise exception 'FAIL 9: the admin could not remove the StellaXafe person';
  end if;
end $$;
reset role;
do $$
begin
  begin
    update public.staff set is_active = false where id = '00000000-0000-0000-0000-0000000004e1';
    raise exception 'FAIL 9: the last admin was switched off';
  exception when invalid_parameter_value then null;
  end;
  begin
    update public.staff set role = 'sales' where id = '00000000-0000-0000-0000-0000000004e1';
    raise exception 'FAIL 9: the last admin became sales';
  exception when invalid_parameter_value then null;
  end;
end $$;
\echo 'PASS 9: an admin can remove another, and one always stays'


-- ===== 10. The removed person opens the next place ===========================
set local role service_role;
select private.make_setup_code('Test Five') as code5 \gset
reset role;
select set_config('test.code5', :'code5', true);
do $$ begin
  if pg_temp.hand_in(current_setting('test.code5'), 'stella@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 10: a removed person could not use a new code';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e2"}', true);
set local role authenticated;
do $$
begin
  if public.finish_setup('Next Pharmacy', 'pharmacy') <> 'done' then
    raise exception 'FAIL 10: a removed person could not open the next place';
  end if;
  if (select string_agg(name, ',') from public.places) <> 'Next Pharmacy' then
    raise exception 'FAIL 10: they still see the old place';
  end if;
  if (select count(*) from public.past_staff) <> 0 then
    raise exception 'FAIL 10: they read the old place''s past staff';
  end if;
  if public.my_pin_state() <> 'none' then
    raise exception 'FAIL 10: the old PIN came along';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e1"}', true);
set local role authenticated;
do $$
begin
  if (select full_name from public.past_staff) is distinct from 'Stella Person' then
    raise exception 'FAIL 10: the old place lost the name';
  end if;
end $$;
reset role;
\echo 'PASS 10: a removed person opens the next place, and the old one keeps the name'


-- ===== 11. Somebody suspended cannot open a place ============================
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004e3', 'suspended@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role, is_active) values
  ('00000000-0000-0000-0000-0000000004e3', 941, 'Suspended E', 'suspended@test.pharmacy', 'sales', false);
insert into private.setup_codes (code_hash, label, used_email, used_name, used_at, expires_at)
values ('made-up', 'Forced', 'suspended@test.pharmacy', 'Suspended E', now(), now() + interval '1 hour');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e3"}', true);
set local role authenticated;
do $$
begin
  if public.my_setup() is not null or public.finish_setup('Escape', 'pharmacy') <> 'has_place' then
    raise exception 'FAIL 11: a suspended person opened a place';
  end if;
end $$;
reset role;
do $$ begin
  if pg_temp.hand_in(current_setting('test.code4'), 'suspended@test.pharmacy') = 'ok' then
    raise exception 'FAIL 11: a suspended person used a code';
  end if;
end $$;
\echo 'PASS 11: a suspended person cannot open a place'

rollback;
