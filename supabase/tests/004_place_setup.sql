-- =============================================================================
-- 004_place_setup.sql: tests for opening a place with a setup code.
--
-- What this proves: only StellaXafe makes a code; the door refuses without
-- the Worker's secret; a code is redeemed once, by the person who signs in,
-- with no time limit; 3 wrong codes wait 30 minutes; a stranger still cannot make an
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
declare answer jsonb;
begin
  set local role anon;
  answer := public.open_setup_code('made-up-app-server-secret-0123456789', code, email, visitor);
  reset role;
  if answer ? 'id' then raise exception 'FAIL: the door gave away the id of a code'; end if;
  return answer ->> 'answer';
end $$;

-- The first screen: the code alone.
create function pg_temp.look(code text, visitor text default 'v1')
returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  set local role anon;
  answer := public.check_setup_code('made-up-app-server-secret-0123456789', code, visitor);
  reset role;
  return answer;
end $$;

-- Signs in as one made up person.
create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who)::text, true);
$$;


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
    perform public.open_setup_code('not-the-secret-not-the-secret-not-it', current_setting('test.code1'), 'a@test.pharmacy', 'v');
    raise exception 'FAIL 2: the door opened with a wrong secret';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.open_setup_code(null, current_setting('test.code1'), 'a@test.pharmacy', 'v');
    raise exception 'FAIL 2: the door opened with no secret';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.check_setup_code('not-the-secret-not-the-secret-not-it', current_setting('test.code1'), 'v');
    raise exception 'FAIL 2: the first door opened with a wrong secret';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.try_setup_code(current_setting('test.code1'), 'v');
    raise exception 'FAIL 2: a stranger looked a code up with no secret at all';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 2: the door refuses without the Worker''s secret'


-- ===== 3. The code alone, then the email; 3 wrong codes wait 30 minutes ======
do $$
declare answer jsonb;
begin
  -- Looking at a code uses nothing up.
  if pg_temp.look(' ' || lower(current_setting('test.code1')) || ' ') <> '{"answer":"ok"}'
     or pg_temp.look(current_setting('test.code1')) <> '{"answer":"ok"}' then
    raise exception 'FAIL 3: a right code was refused (small letters and spaces are fine)';
  end if;
  if exists (select 1 from private.setup_codes where given_email is not null) then
    raise exception 'FAIL 3: looking at a code used it';
  end if;
  -- A misspelt email, then the right one: the code still works.
  if pg_temp.hand_in(current_setting('test.code1'), 'nwe@test.pharmacy') <> 'ok'
     or pg_temp.hand_in(current_setting('test.code1'), 'New@Test.Pharmacy') <> 'ok' then
    raise exception 'FAIL 3: a misspelt email wasted the code';
  end if;
  if private.has_open_setup('nwe@test.pharmacy') or not private.has_open_setup('new@test.pharmacy') then
    raise exception 'FAIL 3: the misspelt email can still make an account';
  end if;
  if pg_temp.hand_in(current_setting('test.code2'), 'admin-e@test.pharmacy') <> 'has_place' then
    raise exception 'FAIL 3: somebody who works in a place opened a code';
  end if;
  -- One email, two codes, neither redeemed: the later one, and the first is free.
  if pg_temp.hand_in(current_setting('test.code2'), 'new@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 3: the second code was refused';
  end if;
  if (select count(*) from private.setup_codes where given_email = 'new@test.pharmacy') <> 1
     or pg_temp.hand_in(current_setting('test.code1'), 'new@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 3: one email held two codes';
  end if;

  -- Two wrong, then the third waits 30 minutes, on both screens.
  answer := pg_temp.look('SX-WRNG-CDDD', 'guesser');
  if answer <> '{"answer":"not_right","tries_left":2}' then raise exception 'FAIL 3: first wrong code: %', answer; end if;
  if pg_temp.hand_in('SX-WRNG-CDDD', 'x@test.pharmacy', 'guesser') <> 'not_right' then
    raise exception 'FAIL 3: a wrong code was taken with an email';
  end if;
  answer := pg_temp.look('SX-WRNG-CDDD', 'guesser');
  if answer <> '{"answer":"wait","minutes":30}' then raise exception 'FAIL 3: third wrong code: %', answer; end if;
  if pg_temp.look(current_setting('test.code2'), 'guesser') ->> 'answer' <> 'wait'
     or pg_temp.hand_in(current_setting('test.code2'), 'x@test.pharmacy', 'guesser') <> 'wait' then
    raise exception 'FAIL 3: a guesser was not stopped after 3 wrong codes';
  end if;
  if pg_temp.look('SX-WRNG-CDDD', 'somebody else') ->> 'answer' <> 'not_right' then
    raise exception 'FAIL 3: one guesser stopped everybody';
  end if;
  -- 29 minutes on, still waiting. Then the wait is over and the count starts again.
  update private.setup_visitors set wait_until = now() + interval '1 minute', last_wrong_at = now() - interval '29 minutes'
  where wait_until is not null;
  if pg_temp.look(current_setting('test.code2'), 'guesser') <> '{"answer":"wait","minutes":1}' then
    raise exception 'FAIL 3: the wait ended early';
  end if;
  update private.setup_visitors set wait_until = now() where wait_until is not null;
  if pg_temp.look(current_setting('test.code2'), 'guesser') ->> 'answer' <> 'ok'
     or pg_temp.look('SX-WRNG-CDDD', 'guesser') <> '{"answer":"not_right","tries_left":2}' then
    raise exception 'FAIL 3: the count did not start again after the wait';
  end if;
  -- Two wrong codes long apart do not add up.
  update private.setup_visitors set last_wrong_at = now() - interval '31 minutes', wrong = 2, wait_until = null;
  if pg_temp.look('SX-WRNG-CDDD', 'guesser') <> '{"answer":"not_right","tries_left":2}' then
    raise exception 'FAIL 3: old wrong codes still count';
  end if;
  if exists (select 1 from private.setup_visitors where visitor in ('guesser', 'somebody else')) then
    raise exception 'FAIL 3: a visitor''s address is kept as it is';
  end if;
  insert into private.setup_visitors select 'many-' || i, 2, now(), null from generate_series(1, 100) i;
  if pg_temp.look(current_setting('test.code2'), 'fresh visitor') ->> 'answer' <> 'wait' then
    raise exception 'FAIL 3: 200 wrong codes from many visitors were not stopped';
  end if;
  delete from private.setup_visitors;
end $$;
\echo 'PASS 3: the code alone comes first, and 3 wrong codes wait 30 minutes'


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
  if public.finish_setup('Made Up Person', 'Too Early', 'pharmacy') <> 'not_open' then
    raise exception 'FAIL 5: a place was opened before the code was redeemed';
  end if;
  if public.my_setup() ->> 'only_kind' is distinct from 'pharmacy'
     or public.my_setup() -> 'open_kinds' <> '["pharmacy"]'::jsonb then
    raise exception 'FAIL 5: my_setup says the wrong thing';
  end if;
  -- Signed in: the code is redeemed. Asked again (another phone): the same.
  if public.my_setup() ->> 'only_kind' is distinct from 'pharmacy' then
    raise exception 'FAIL 5: the setup cannot be carried on';
  end if;
  begin
    perform public.finish_setup(' ', 'No Name', 'pharmacy');
    raise exception 'FAIL 5: a place was opened by nobody';
  exception when invalid_parameter_value then null;
  end;
  if public.finish_setup('Made Up Person', 'Wrong Kind', 'hospital') <> 'kind_not_paid' then
    raise exception 'FAIL 5: a kind that was not paid for was opened';
  end if;
  if public.finish_setup('Made Up Person', 'Made Up Pharmacy', 'pharmacy', 'Delta', '08000000000') <> 'done' then
    raise exception 'FAIL 5: the place was not opened';
  end if;
  if public.finish_setup('Made Up Person', 'Made Up Pharmacy', 'pharmacy') <> 'done' then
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
  if pg_temp.hand_in(current_setting('test.code1'), 'other@test.pharmacy', 'v5') <> 'not_right' then
    raise exception 'FAIL 5: a finished code was used again';
  end if;
  if private.cancel_setup_code(current_setting('test.code1')) <> 'already_open' then
    raise exception 'FAIL 5: the code of an open place was cancelled';
  end if;
end $$;
\echo 'PASS 5: setting up makes one place, with its admin and its starter list'


-- ===== 6. A code is redeemed once, has no time limit, and can be cancelled ===
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004f2', 'late@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000004f3', 'nobody@test.pharmacy');
do $$ begin
  if pg_temp.hand_in(current_setting('test.code2'), 'late@test.pharmacy') <> 'ok' then
    raise exception 'FAIL 6: the code was refused';
  end if;
end $$;
select pg_temp.be('00000000-0000-0000-0000-0000000004f3');
set local role authenticated;
do $$ begin
  if public.my_setup() is not null or public.finish_setup('Made Up Person', 'No Code', 'pharmacy') <> 'not_open' then
    raise exception 'FAIL 6: a person with no code opened a place';
  end if;
end $$;
reset role;
select pg_temp.be('00000000-0000-0000-0000-0000000004f2');
set local role authenticated;
do $$ begin
  if public.my_setup() is null then raise exception 'FAIL 6: the code was not redeemed'; end if;
end $$;
reset role;
do $$ begin
  -- Redeemed: dead for everybody, its owner too, who carries on by signing in.
  if pg_temp.look(current_setting('test.code2'), 'v6') ->> 'answer' <> 'not_right'
     or pg_temp.hand_in(current_setting('test.code2'), 'other@test.pharmacy', 'v7') <> 'not_right' then
    raise exception 'FAIL 6: a redeemed code worked again';
  end if;
  if pg_temp.hand_in(current_setting('test.code3'), 'late@test.pharmacy') <> 'has_setup' then
    raise exception 'FAIL 6: a second code was taken with a setup still open';
  end if;
  -- 60 days later the setup is still theirs.
  update private.setup_codes set given_at = given_at - interval '60 days', redeemed_at = redeemed_at - interval '60 days'
  where given_email = 'late@test.pharmacy';
  if not private.has_open_setup('late@test.pharmacy') then
    raise exception 'FAIL 6: the setup ran out';
  end if;
end $$;
set local role authenticated;
do $$ begin
  if public.my_setup() is null then raise exception 'FAIL 6: the setup could not be carried on 60 days later'; end if;
end $$;
reset role;
-- StellaXafe can still cancel it, before and after it is redeemed.
do $$ begin
  if private.cancel_setup_code(current_setting('test.code2')) <> 'cancelled' then
    raise exception 'FAIL 6: a setup under way could not be cancelled';
  end if;
  if private.has_open_setup('late@test.pharmacy')
     or private.cancel_setup_code(current_setting('test.code3')) <> 'cancelled'
     or pg_temp.look(current_setting('test.code3'), 'v8') ->> 'answer' <> 'not_right' then
    raise exception 'FAIL 6: cancelling a code did not work';
  end if;
end $$;
set local role authenticated;
do $$
begin
  if public.my_setup() is not null or public.finish_setup('Made Up Person', 'Cancelled Place', 'pharmacy') <> 'not_open' then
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
  if public.my_setup() is null then raise exception 'FAIL 6: the code was not redeemed'; end if;
  if public.finish_setup('Made Up Person', 'Early Hospital', 'hospital') <> 'kind_not_open' then
    raise exception 'FAIL 6: a hospital was opened before it is built';
  end if;
end $$;
reset role;
\echo 'PASS 6: a code is redeemed once, never runs out, and can be cancelled'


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
  if public.change_staff_access('00000000-0000-0000-0000-0000000004e1', 'suspend', '1111') <> 'not_yourself' then
    raise exception 'FAIL 9: an admin suspended themselves';
  end if;
  if public.change_staff_access('00000000-0000-0000-0000-0000000004e2', 'revoke', '1111') <> 'done' then
    raise exception 'FAIL 9: the admin could not remove the StellaXafe person';
  end if;
  if public.change_staff_access('00000000-0000-0000-0000-0000000004e1', 'revoke', '9999') <> 'wrong_pin' then
    raise exception 'FAIL 9: an admin left with a wrong PIN';
  end if;
  if public.change_staff_access('00000000-0000-0000-0000-0000000004e1', 'revoke', '1111') <> 'last_admin' then
    raise exception 'FAIL 9: the last admin removed themselves';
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
    update public.staff set role = 'sales', can_admin = false where id = '00000000-0000-0000-0000-0000000004e1';
    raise exception 'FAIL 9: the last admin became sales';
  exception when invalid_parameter_value then null;
  end;
end $$;
-- A pharmacist with admin access joins, so the first admin may leave.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000004e5', 'pharm-e@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role, can_admin) values
  ('00000000-0000-0000-0000-0000000004e5', 941, 'Pharm E', 'pharm-e@test.pharmacy', 'pharmacist', true);
savepoint before_leaving;
set local role authenticated;
do $$
begin
  if public.change_staff_access('00000000-0000-0000-0000-0000000004e1', 'revoke', '1111') <> 'done' then
    raise exception 'FAIL 9: an admin could not remove themselves';
  end if;
  if (select count(*) from public.staff) <> 0 then
    raise exception 'FAIL 9: somebody who left still sees the staff';
  end if;
end $$;
reset role;
rollback to savepoint before_leaving;
\echo 'PASS 9: an admin removes anybody or themselves with the PIN, and one always stays'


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
  if public.my_setup() is null then raise exception 'FAIL 10: the code was not redeemed'; end if;
  if public.finish_setup('Made Up Person', 'Next Pharmacy', 'pharmacy') <> 'done' then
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
insert into private.setup_codes (code_hash, label, given_email, given_at, redeemed_at)
values ('made-up', 'Forced', 'suspended@test.pharmacy', now(), now());
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000004e3"}', true);
set local role authenticated;
do $$
begin
  if public.my_setup() is not null or public.finish_setup('Made Up Person', 'Escape', 'pharmacy') <> 'has_place' then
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
