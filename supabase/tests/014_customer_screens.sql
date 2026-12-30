-- =============================================================================
-- 014_customer_screens.sql: tests for the customer's screen (request 374).
--
-- What this proves: only who sells connects one, and only for their own place;
-- the screen gets its sale with its own key and nothing with another; a sale
-- left too long is gone; a disconnected screen gets nothing; nobody reads the
-- key's fingerprint or what is shown from the table.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (971, 'Test Pharmacy A', 'pharmacy'), (972, 'Test Pharmacy B', 'pharmacy');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000007' || who)::uuid, who || '-7@test.pharmacy'
from unnest(array['a1', 'a2', 'a3', 'b1']) as who;
insert into public.staff (id, place_id, full_name, email, role)
select ('00000000-0000-0000-0000-0000000007' || p.who)::uuid, p.place, 'Person ' || p.who,
       p.who || '-7@test.pharmacy', p.role::public.staff_role
from (values ('a1', 971, 'sales'), ('a2', 971, 'pharmacist'), ('a3', 971, 'admin'),
             ('b1', 972, 'pharmacist')) as p (who, place, role);
create function pg_temp.am(who text) returns void language sql as
$$ select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000007%s"}', who), true) $$;

-- A made up key and its 6 letters. The second key has the same 6 letters.
create temp table keys as
select repeat('ab', 32) as mine, private.screen_code(sha256(convert_to(repeat('ab', 32), 'UTF8'))) as code,
       repeat('cd', 32) as other;
grant select on keys to anon, authenticated;

-- ===== 0. The same 6 letters as the app works out (web/lib/screen/key.test.ts) =====
do $$ begin
  if (select code from keys) <> '9U3VMT' then
    raise exception 'FAIL 0: the code is %', (select code from keys);
  end if;
end $$;

-- ===== 1. Who may connect one =====
set local role anon;
do $$ begin
  if public.look_at_screen((select mine from keys)) is not null then
    raise exception 'FAIL 1: a screen nobody connected got an answer';
  end if;
  begin
    perform public.connect_screen('ABCDEF'); raise exception 'FAIL 1: connected with nobody signed in';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
do $$
declare made jsonb;
begin
  perform pg_temp.am('a3');
  begin
    perform public.connect_screen((select code from keys)); raise exception 'FAIL 1: the admin does not sell';
  exception when insufficient_privilege then null; end;
  perform pg_temp.am('a1');
  begin
    perform public.connect_screen('ABC'); raise exception 'FAIL 1: half a code was taken';
  exception when invalid_parameter_value then null; end;
  -- Small letters and a space are fine. Twice is one screen.
  made := public.connect_screen(lower((select substr(code, 1, 3) || ' ' || substr(code, 4) from keys)));
  if (made ->> 'number')::int <> 1 or public.connect_screen((select code from keys)) <> made then
    raise exception 'FAIL 1: it did not connect as one screen: %', made;
  end if;
  perform set_config('test.screen', made ->> 'id', true);
  if (public.connect_screen('ABCDEF') ->> 'number')::int <> 2 then
    raise exception 'FAIL 1: the second is not Screen 2';
  end if;
  -- Another place cannot take it, use it or see it.
  perform pg_temp.am('b1');
  begin
    perform public.connect_screen((select code from keys)); raise exception 'FAIL 1: another place took it';
  exception when invalid_parameter_value then null; end;
  if public.show_on_screen(current_setting('test.screen')::bigint, '{"total": 1}')
     or public.disconnect_screen(current_setting('test.screen')::bigint)
     or exists (select 1 from public.screens) then
    raise exception 'FAIL 1: another place reached it';
  end if;
end $$;
\echo 'PASS 1: only who sells connects a screen, in their own place'


-- ===== 2. The sale, with the right key only =====
do $$ begin
  perform pg_temp.am('a2');
  if not public.show_on_screen(current_setting('test.screen')::bigint, '{"total": 500}') then
    raise exception 'FAIL 2: it could not be shown';
  end if;
  perform pg_temp.am('a3');
  begin
    perform public.show_on_screen(current_setting('test.screen')::bigint, '{"total": 1}');
    raise exception 'FAIL 2: the admin does not sell';
  exception when insufficient_privilege then null; end;
  begin
    perform public.disconnect_screen(current_setting('test.screen')::bigint);
    raise exception 'FAIL 2: the admin does not sell';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.screens) then raise exception 'FAIL 2: the admin sees the screens'; end if;
  perform pg_temp.am('a2');
  if (select count(*) from public.screens) <> 2 then raise exception 'FAIL 2: a seller does not see both'; end if;
end $$;
set local role anon;
do $$
declare seen jsonb;
begin
  seen := public.look_at_screen((select mine from keys));
  if seen is distinct from '{"number": 1, "place": "Test Pharmacy A", "showing": {"total": 500}}'::jsonb then
    raise exception 'FAIL 2: the screen got %', seen;
  end if;
  if public.look_at_screen((select other from keys)) is not null or public.look_at_screen('') is not null
     or public.look_at_screen(null) is not null then
    raise exception 'FAIL 2: another key got an answer';
  end if;
end $$;
-- Another key with the same 6 letters: the first one was remembered.
reset role;
update public.screens set key_print = sha256('somebody else') where id = current_setting('test.screen')::bigint;
set local role anon;
do $$ begin
  if public.look_at_screen((select mine from keys)) is not null then
    raise exception 'FAIL 2: the same letters were enough without the first key';
  end if;
end $$;
reset role;
update public.screens set key_print = null where id = current_setting('test.screen')::bigint;
do $$ begin
  perform public.look_at_screen((select mine from keys));
  if (select key_print from public.screens where id = current_setting('test.screen')::bigint)
     is distinct from sha256(convert_to((select mine from keys), 'UTF8')) then
    raise exception 'FAIL 2: the first key was not remembered';
  end if;
end $$;
\echo 'PASS 2: the screen gets its sale, and only with its own key'


-- ===== 3. Left too long, and disconnected =====
update public.screens set shown_at = now() - interval '16 minutes' where id = current_setting('test.screen')::bigint;
do $$ begin
  if public.look_at_screen((select mine from keys)) -> 'showing' <> 'null'::jsonb then
    raise exception 'FAIL 3: an old sale is still shown';
  end if;
  perform pg_temp.am('a1');
  if not public.disconnect_screen(current_setting('test.screen')::bigint)
     or public.show_on_screen(current_setting('test.screen')::bigint, '{"total": 1}')
     or public.look_at_screen((select mine from keys)) is not null then
    raise exception 'FAIL 3: a disconnected screen still works';
  end if;
  -- Its number is free again.
  if (public.connect_screen('ABCDEG') ->> 'number')::int <> 1 then
    raise exception 'FAIL 3: the number was not given again';
  end if;
end $$;
\echo 'PASS 3: an old sale is gone, and so is a disconnected screen'


-- ===== 4. The table itself =====
do $$ begin
  if has_table_privilege('anon', 'public.screens', 'select')
     or has_column_privilege('authenticated', 'public.screens', 'key_print', 'select')
     or has_column_privilege('authenticated', 'public.screens', 'showing', 'select')
     or has_table_privilege('authenticated', 'public.screens', 'insert')
     or has_table_privilege('authenticated', 'public.screens', 'update')
     or has_table_privilege('authenticated', 'public.screens', 'delete') then
    raise exception 'FAIL 4: the table can be read or written directly';
  end if;
  if not exists (select 1 from public.activity_log where table_name = 'screens') then
    raise exception 'FAIL 4: connecting a screen is not in the activity log';
  end if;
end $$;
\echo 'PASS 4: the table is closed, and connecting is in the activity log'
rollback;
