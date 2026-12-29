-- =============================================================================
-- 010_stock_count.sql: tests for counting, correcting and taking expired
-- stock off (request 374).
--
-- What this proves: fewer comes off the oldest line; more is its own line;
-- every change is on the record with who and why; a number that moved, a
-- double tap, a wrong date and a wrong line change nothing; "Expired" is only
-- for what has expired; sales, another pharmacy, a laboratory and signed out
-- people are refused; nobody writes the record directly.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (971, 'Test Pharmacy A', 'pharmacy'), (972, 'Test Pharmacy B', 'pharmacy'),
  (973, 'Test Laboratory', 'laboratory');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a2', 'sales-a7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007a3', 'store-a7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007b1', 'admin-b7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007c1', 'admin-c7@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000007a2', 971, 'Sales A', 'sales-a7@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000007a3', 971, 'Store A', 'store-a7@test.pharmacy', 'store_keeper'),
  ('00000000-0000-0000-0000-0000000007b1', 972, 'Admin B', 'admin-b7@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000007c1', 973, 'Admin C', 'admin-c7@test.pharmacy', 'admin');
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source)
overriding system value values
  (97101, 971, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy');
-- Two deliveries with the same date, one with another, and one that expired.
insert into public.stock_batches (id, place_id, medicine_id, expires_on, received, remaining, added_by)
overriding system value values
  (971001, 971, 97101, '2035-06-30', 100, 40, '00000000-0000-0000-0000-0000000007a3'),
  (971002, 971, 97101, '2035-06-30', 100, 100, '00000000-0000-0000-0000-0000000007a3'),
  (971003, 971, 97101, '2036-01-31', 50, 50, '00000000-0000-0000-0000-0000000007a3'),
  (971004, 971, 97101, '2020-01-31', 30, 30, '00000000-0000-0000-0000-0000000007a3');

create function pg_temp.left_of(day date) returns bigint language sql as
$$ select coalesce(sum(remaining), 0) from public.stock_batches where medicine_id = 97101 and expires_on = day $$;


-- ===== 1. Fewer, more, the same, and a date nobody had =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a3"}', true);
set local role authenticated;
do $$
begin
  perform public.set_stock(97101, '[{"expires_on":"2035-06-30","was":140,"now_is":90},
    {"expires_on":"2036-01-31","was":50,"now_is":50},{"expires_on":"2037-01-31","was":0,"now_is":10}]',
    'Counted the shelf');
  if (select array_agg(remaining order by id) from public.stock_batches where id in (971001, 971002))
     is distinct from array[0, 90] then
    raise exception 'FAIL 1: it did not come off the oldest line first';
  end if;
  if pg_temp.left_of('2036-01-31') <> 50 or pg_temp.left_of('2037-01-31') <> 10 then
    raise exception 'FAIL 1: the other dates are wrong';
  end if;
  perform public.set_stock(97101, '[{"expires_on":"2036-01-31","was":50,"now_is":65}]', 'Typed wrong before');
  if not exists (select 1 from public.stock_batches where medicine_id = 97101
      and expires_on = '2036-01-31' and source = 'count' and received = 15 and remaining = 15)
     or (select received from public.stock_batches where id = 971003) <> 50 then
    raise exception 'FAIL 1: more on the shelf is not its own line';
  end if;
  if (select count(*) from public.stock_changes where medicine_id = 97101 and changed_by = auth.uid()
      and place_id = 971) <> 4
     or not exists (select 1 from public.stock_changes where was = 140 and now_is = 90
      and reason = 'Counted the shelf' and expires_on = '2035-06-30') then
    raise exception 'FAIL 1: the record is not right';
  end if;
end $$;
\echo 'PASS 1: a count changes the store and is on the record'


-- ===== 2. What is refused, whole =====
do $$
declare
  wrong record;
  before bigint := (select sum(remaining) from public.stock_batches where medicine_id = 97101);
  lines_before bigint := (select count(*) from public.stock_changes);
begin
  for wrong in select * from (values
    ('a number that moved', '[{"expires_on":"2037-01-31","was":10,"now_is":5},{"expires_on":"2035-06-30","was":140,"now_is":80}]', 'Counted the shelf', '%has changed%'),
    ('a double tap of a right count', '[{"expires_on":"2036-01-31","was":50,"now_is":50}]', 'Counted the shelf', '%moment ago%'),
    ('the same date twice', '[{"expires_on":"2037-01-31","was":10,"now_is":5},{"expires_on":"2037-01-31","was":10,"now_is":6}]', 'Counted the shelf', '%not right%'),
    ('below 0', '[{"expires_on":"2037-01-31","was":10,"now_is":-1}]', 'Counted the shelf', '%not right%'),
    ('no number', '[{"expires_on":"2037-01-31","was":10}]', 'Counted the shelf', '%not right%'),
    ('no reason', '[{"expires_on":"2037-01-31","was":10,"now_is":5}]', ' ', '%Say why%'),
    ('no date', '[{"expires_on":null,"was":0,"now_is":5}]', 'Counted the shelf', '%needs its expiry%'),
    ('a new date that expired', '[{"expires_on":"2021-01-31","was":0,"now_is":5}]', 'Counted the shelf', '%already expired%'),
    ('a date too far', '[{"expires_on":"2090-01-31","was":0,"now_is":5}]', 'Counted the shelf', '%too far%'),
    ('good stock taken off as expired', '[{"expires_on":"2037-01-31","was":10,"now_is":0}]', 'Expired', '%not expired%'),
    ('part of an expired one', '[{"expires_on":"2020-01-31","was":30,"now_is":5}]', 'Expired', '%not expired%'),
    ('nothing', '[]', 'Counted the shelf', '%Enter a number%')
  ) as w (what, lines, why, words) loop
    begin
      perform public.set_stock(97101, wrong.lines::jsonb, wrong.why);
      raise exception 'FAIL 2: % was let in', wrong.what;
    exception when others then
      if sqlerrm not like wrong.words then
        raise exception 'FAIL 2: % said %', wrong.what, sqlerrm;
      end if;
    end;
  end loop;
  if (select sum(remaining) from public.stock_batches where medicine_id = 97101) <> before
     or (select count(*) from public.stock_changes) <> lines_before then
    raise exception 'FAIL 2: a refused save still changed something';
  end if;
end $$;
\echo 'PASS 2: a wrong save changes nothing'


-- ===== 3. Taking expired stock off =====
do $$
begin
  perform public.set_stock(97101, '[{"expires_on":"2020-01-31","was":30,"now_is":0}]', 'Expired');
  if pg_temp.left_of('2020-01-31') <> 0
     or not exists (select 1 from public.stock_batches where id = 971004 and received = 30)
     or not exists (select 1 from public.stock_changes where reason = 'Expired' and was = 30) then
    raise exception 'FAIL 3: expired stock was not taken off, or was deleted';
  end if;
end $$;
\echo 'PASS 3: expired stock comes off and stays on the record'


-- ===== 4. Nobody writes the record or the store directly =====
do $$
declare
  try text;
begin
  foreach try in array array[
    'update public.stock_changes set was = 0', 'delete from public.stock_changes',
    'insert into public.stock_changes (place_id, medicine_id, was, now_is, reason, changed_by) values (971, 97101, 1, 0, ''zz'', auth.uid())',
    'update public.stock_batches set remaining = 0'
  ] loop
    begin
      execute try;
      raise exception 'FAIL 4: % was let in', try;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
\echo 'PASS 4: the record cannot be changed or deleted'


-- ===== 5. Who is refused =====
do $$
declare
  who text;
begin
  foreach who in array array['a2', 'b1', 'c1'] loop
    perform set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000007%s"}', who), true);
    if exists (select 1 from public.stock_changes) then
      raise exception 'FAIL 5: % reads the record', who;
    end if;
    begin
      perform public.set_stock(97101, '[{"expires_on":"2037-01-31","was":10,"now_is":5}]', 'Counted the shelf');
      raise exception 'FAIL 5: % was let in', who;
    exception
      when insufficient_privilege then
        if who = 'b1' then raise exception 'FAIL 5: b1 was refused for the wrong reason'; end if;
      when no_data_found then
        if who <> 'b1' then raise exception 'FAIL 5: % got past the role check', who; end if;
    end;
  end loop;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
begin
  begin
    perform public.set_stock(97101, '[{"expires_on":"2037-01-31","was":10,"now_is":5}]', 'Counted the shelf');
    raise exception 'FAIL 5: signed out was let in';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.stock_changes;
    raise exception 'FAIL 5: signed out read the record';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 5: sales, another pharmacy, a laboratory and signed out are refused'


-- ===== 6. The activity log has each one =====
do $$
begin
  if (select count(*) from public.activity_log where table_name = 'stock_changes' and place_id = 971
      and actor_id = '00000000-0000-0000-0000-0000000007a3') <> 5 then
    raise exception 'FAIL 6: the activity log missed a change';
  end if;
end $$;
\echo 'PASS 6: the activity log has every change'

rollback;
