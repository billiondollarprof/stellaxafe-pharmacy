-- =============================================================================
-- 001_foundation.sql: tests for the foundation (pharmacies, staff, invites,
-- PIN, presence, activity log).
--
-- What this proves: each pharmacy sees only its own rows; only the owner
-- invites and manages staff; strangers cannot sign up; the PIN locks after
-- 5 wrong tries; nobody signed out can touch anything; only StellaXafe's
-- service key can start a pharmacy; the log is written by the database alone.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

-- Two made up pharmacies, each with an owner and one more person.
-- A: owner a1, sales a2. B: owner b1.
insert into public.pharmacies (id, name) overriding system value values
  (901, 'Test Pharmacy A'), (902, 'Test Pharmacy B');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'owner-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000001a2', 'sales-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000001b1', 'owner-b@test.pharmacy');
insert into public.staff (id, pharmacy_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000001a1', 901, 'Owner A', 'owner-a@test.pharmacy', 'owner'),
  ('00000000-0000-0000-0000-0000000001a2', 901, 'Sales A', 'sales-a@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000001b1', 902, 'Owner B', 'owner-b@test.pharmacy', 'owner');

-- Both owners choose a PIN.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
select public.set_my_pin('1111');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001b1"}', true);
set local role authenticated;
select public.set_my_pin('2222');
reset role;


-- ===== 1. can_admin follows the role =========================================
do $$
begin
  if (select can_admin from public.staff where id = '00000000-0000-0000-0000-0000000001a1') is not true
     or (select can_admin from public.staff where id = '00000000-0000-0000-0000-0000000001a2') is not false then
    raise exception 'FAIL 1: can_admin does not follow the role';
  end if;
end $$;
\echo 'PASS 1: only the owner counts as admin'


-- ===== 2. A pharmacy sees only its own rows ==================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.pharmacies) <> 1
     or (select id from public.pharmacies) <> 901 then
    raise exception 'FAIL 2: owner A sees another pharmacy';
  end if;
  if exists (select 1 from public.staff where pharmacy_id <> 901) then
    raise exception 'FAIL 2: owner A sees staff of pharmacy B';
  end if;
  if (select count(*) from public.staff) <> 2 then
    raise exception 'FAIL 2: owner A does not see their own two staff';
  end if;
  if exists (select 1 from public.activity_log where pharmacy_id is distinct from 901) then
    raise exception 'FAIL 2: owner A sees another pharmacy''s log';
  end if;
end $$;
reset role;
\echo 'PASS 2: each pharmacy sees only its own pharmacy, staff and log'


-- ===== 3. Only the owner invites, and only into their own pharmacy ===========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a2"}', true);
set local role authenticated;
do $$
begin
  perform public.invite_staff('new1@test.pharmacy', 'New Person', 'sales');
  raise exception 'FAIL 3: a sales person sent an invitation';
exception when insufficient_privilege then
  null;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
declare
  answer text;
begin
  answer := public.invite_staff('New1@Test.Pharmacy ', 'New Person', 'pharmacist');
  if answer <> 'invited' then
    raise exception 'FAIL 3: the owner could not invite (%)', answer;
  end if;
  answer := public.invite_staff('new1@test.pharmacy', 'New Person', 'pharmacist');
  if answer <> 'already_sent' then
    raise exception 'FAIL 3: a double tap was not stopped (%)', answer;
  end if;
  if (select pharmacy_id from public.staff_invites where email = 'new1@test.pharmacy') <> 901 then
    raise exception 'FAIL 3: the invitation is not in pharmacy A';
  end if;
  -- The fourth role: a store keeper can be invited too.
  answer := public.invite_staff('keeper1@test.pharmacy', 'Store Keeper A', 'store_keeper');
  if answer <> 'invited'
     or (select role from public.staff_invites where email = 'keeper1@test.pharmacy') <> 'store_keeper' then
    raise exception 'FAIL 3: the owner could not invite a store keeper (%)', answer;
  end if;
end $$;
reset role;
\echo 'PASS 3: only the owner invites, into their own pharmacy, once'


-- ===== 4. Another pharmacy cannot take or see A's people =====================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001b1"}', true);
set local role authenticated;
do $$
begin
  if public.invite_staff('sales-a@test.pharmacy', 'Sales A', 'sales') <> 'not_available' then
    raise exception 'FAIL 4: owner B could invite A''s staff';
  end if;
  -- Wait 30 seconds is not possible here, so a fresh email tests the waiting invite.
  if exists (select 1 from public.staff_invites where email = 'new1@test.pharmacy') then
    raise exception 'FAIL 4: owner B sees A''s invitation';
  end if;
end $$;
reset role;
-- A's waiting invitation cannot be taken over by B either (asked by a
-- different person, so the double tap rule does not answer first).
update public.staff_invites set invited_by = null where email = 'new1@test.pharmacy';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001b1"}', true);
set local role authenticated;
do $$
begin
  if public.invite_staff('new1@test.pharmacy', 'Taken', 'sales') <> 'not_available' then
    raise exception 'FAIL 4: owner B took over A''s waiting invitation';
  end if;
  -- Owner B cannot suspend A's sales person, even with B's own PIN.
  begin
    perform public.change_staff_access('00000000-0000-0000-0000-0000000001a2', 'suspend', '2222');
    raise exception 'FAIL 4: owner B suspended A''s staff';
  exception when invalid_parameter_value then
    null;
  end;
  -- Owner B cannot change A's staff through the table either.
  update public.staff set role = 'owner' where id = '00000000-0000-0000-0000-0000000001a2';
end $$;
reset role;
do $$
begin
  if (select role from public.staff where id = '00000000-0000-0000-0000-0000000001a2') <> 'sales'
     or not (select is_active from public.staff where id = '00000000-0000-0000-0000-0000000001a2') then
    raise exception 'FAIL 4: A''s staff were changed by B';
  end if;
end $$;
\echo 'PASS 4: another pharmacy cannot invite, see or change A''s people'


-- ===== 5. The invited person signs in and joins the right pharmacy ===========
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-0000000001a3', 'new1@test.pharmacy');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a3"}', true);
set local role authenticated;
do $$
begin
  if not public.accept_my_invite() then
    raise exception 'FAIL 5: the invitation was not accepted';
  end if;
  if (select pharmacy_id from public.staff where id = (select auth.uid())) <> 901
     or (select role from public.staff where id = (select auth.uid())) <> 'pharmacist' then
    raise exception 'FAIL 5: joined the wrong pharmacy or role';
  end if;
  if public.accept_my_invite() then
    raise exception 'FAIL 5: an invitation was used twice';
  end if;
end $$;
reset role;
\echo 'PASS 5: the first sign in joins the right pharmacy with the right role'


-- ===== 6. Roles: sales cannot change staff; the owner keeps their role =======
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a2"}', true);
set local role authenticated;
update public.staff set role = 'owner' where id = '00000000-0000-0000-0000-0000000001a2';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  begin
    update public.staff set role = 'sales' where id = '00000000-0000-0000-0000-0000000001a1';
    raise exception 'FAIL 6: the owner took away their own owner role';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
do $$
begin
  if (select role from public.staff where id = '00000000-0000-0000-0000-0000000001a2') <> 'sales' then
    raise exception 'FAIL 6: a sales person made themselves owner';
  end if;
end $$;
\echo 'PASS 6: sales cannot raise themselves; the owner cannot drop their own role'


-- ===== 7. Suspending needs the owner's PIN ===================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  if public.change_staff_access('00000000-0000-0000-0000-0000000001a2', 'suspend', '9999') <> 'wrong_pin' then
    raise exception 'FAIL 7: a wrong PIN was accepted';
  end if;
  if public.change_staff_access('00000000-0000-0000-0000-0000000001a2', 'suspend', '1111') <> 'done' then
    raise exception 'FAIL 7: the right PIN did not suspend';
  end if;
end $$;
reset role;
-- The suspended person now sees nothing at all.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a2"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.staff) or exists (select 1 from public.pharmacies) then
    raise exception 'FAIL 7: a suspended person still sees the pharmacy';
  end if;
end $$;
reset role;
\echo 'PASS 7: suspending needs the PIN, and a suspended person sees nothing'


-- ===== 8. The PIN locks after 5 wrong tries ==================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001b1"}', true);
set local role authenticated;
do $$
declare
  answer text;
begin
  for i in 1..5 loop
    answer := public.check_my_pin('0000');
  end loop;
  if answer <> 'locked' or public.check_my_pin('2222') <> 'locked' or public.my_pin_state() <> 'locked' then
    raise exception 'FAIL 8: the PIN did not lock (%)', answer;
  end if;
  -- Choosing a new PIN needs a fresh email code.
  begin
    perform public.set_my_pin('3333');
    raise exception 'FAIL 8: a PIN was changed without a fresh sign in';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
\echo 'PASS 8: 5 wrong tries lock the PIN, and only a fresh code resets it'


-- ===== 9. Nobody signed out can touch anything ===============================
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
declare
  tbl text;
begin
  foreach tbl in array array['pharmacies', 'staff', 'staff_invites', 'staff_sessions', 'activity_log'] loop
    begin
      execute format('select 1 from public.%I limit 1', tbl);
      raise exception 'FAIL 9: anon could read %', tbl;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  begin
    perform public.invite_staff('x@test.pharmacy', 'X Person', 'sales');
    raise exception 'FAIL 9: anon could call invite_staff';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.check_my_pin('1111');
    raise exception 'FAIL 9: anon could call check_my_pin';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
-- And no public function at all can be run by anon.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
  ) then
    raise exception 'FAIL 9: anon can run a public function';
  end if;
end $$;
\echo 'PASS 9: nobody signed out can read a table or run a function'


-- ===== 10. Only StellaXafe's service key starts a pharmacy ===================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  perform private.start_pharmacy('Sneaky', 'sneak@test.pharmacy', 'Sneak Person');
  raise exception 'FAIL 10: a signed in owner started a pharmacy';
exception when insufficient_privilege then
  null;
end $$;
reset role;
set local role service_role;
select private.start_pharmacy('Test Pharmacy C', 'Owner-C@test.pharmacy', 'Owner C') as new_pharmacy \gset
reset role;
do $$
begin
  if not exists (
    select 1 from public.staff_invites
    where email = 'owner-c@test.pharmacy' and role = 'owner' and status = 'waiting'
  ) then
    raise exception 'FAIL 10: the new pharmacy''s owner was not invited';
  end if;
end $$;
-- A person of pharmacy A invited to a new pharmacy by the service key
-- cannot be moved there by signing in: they stay in A.
set local role service_role;
select private.start_pharmacy('Test Pharmacy D', 'sales-a@test.pharmacy', 'Moved') as other_pharmacy \gset
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a2"}', true);
set local role authenticated;
do $$
begin
  if public.accept_my_invite() then
    raise exception 'FAIL 10: a person of pharmacy A joined another pharmacy';
  end if;
end $$;
reset role;
do $$
begin
  if (select pharmacy_id from public.staff where id = '00000000-0000-0000-0000-0000000001a2') <> 901 then
    raise exception 'FAIL 10: a person was moved to another pharmacy';
  end if;
end $$;
\echo 'PASS 10: only the service key starts a pharmacy, and it invites the owner'


-- ===== 11. The log is written by the database, never by a person =============
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  begin
    insert into public.activity_log (pharmacy_id, action, table_name, record_id)
    values (901, 'insert', 'staff', 'x');
    raise exception 'FAIL 11: a person wrote a log line';
  exception when insufficient_privilege then
    null;
  end;
  begin
    delete from public.activity_log;
    raise exception 'FAIL 11: a person deleted log lines';
  exception when insufficient_privilege then
    null;
  end;
  if not exists (
    select 1 from public.activity_log
    where table_name = 'staff' and record_id = '00000000-0000-0000-0000-0000000001a2'
      and 'is_active' = any (changed_fields)
  ) then
    raise exception 'FAIL 11: suspending was not logged';
  end if;
end $$;
reset role;
\echo 'PASS 11: the log is written by the database alone'


-- ===== 12. Presence: each person sees their own; the owner sees all ==========
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
select public.note_presence('start');
reset role;
-- Everything in a test happens at the same moment, so make the owner's
-- stretch older, as it would be in real life.
update public.staff_sessions set started_at = now() - interval '1 hour'
where staff_id = '00000000-0000-0000-0000-0000000001a1';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a3"}', true);
set local role authenticated;
select public.note_presence('start');
select public.note_presence('start');
do $$
begin
  if (select count(*) from public.staff_sessions) <> 2 then
    raise exception 'FAIL 12: the pharmacist does not see exactly their own two stretches';
  end if;
  if exists (select 1 from public.staff_sessions where staff_id <> (select auth.uid())) then
    raise exception 'FAIL 12: the pharmacist sees the owner''s stretches';
  end if;
  if (select count(*) from public.staff_sessions where ended_at is null) <> 1 then
    raise exception 'FAIL 12: a new start did not close the old stretch';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.staff_sessions) <> 3 then
    raise exception 'FAIL 12: the owner does not see every stretch in the pharmacy';
  end if;
  if not exists (
    select 1 from public.staff_sessions
    where staff_id = (select auth.uid()) and ended_at is null
  ) then
    raise exception 'FAIL 12: another person''s start closed the owner''s stretch';
  end if;
end $$;
-- The owner leaves: only the owner's own stretch closes.
select public.note_presence('end');
do $$
begin
  if exists (
    select 1 from public.staff_sessions
    where staff_id = (select auth.uid()) and ended_at is null
  ) then
    raise exception 'FAIL 12: leaving did not close the owner''s stretch';
  end if;
  if not exists (
    select 1 from public.staff_sessions
    where staff_id = '00000000-0000-0000-0000-0000000001a3' and ended_at is null
  ) then
    raise exception 'FAIL 12: the owner leaving closed the pharmacist''s stretch';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001b1"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.staff_sessions) then
    raise exception 'FAIL 12: owner B sees A''s stretches';
  end if;
end $$;
reset role;
\echo 'PASS 12: presence is kept per pharmacy'


-- ===== 13. A closed pharmacy's staff see nothing =============================
update public.pharmacies set is_active = false where id = 901;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.pharmacies) or exists (select 1 from public.staff) then
    raise exception 'FAIL 13: a closed pharmacy''s owner still sees rows';
  end if;
end $$;
reset role;
\echo 'PASS 13: a closed pharmacy shows nothing to its staff'

rollback;
