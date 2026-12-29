-- =============================================================================
-- 008_stock_in.sql: tests for what is in the store (request 374).
--
-- What this proves: several expiry dates in one save are separate lines; one
-- wrong line stops the whole save; a double tap adds nothing; expired stock
-- and a medicine with no date are refused; sales, another pharmacy, a
-- laboratory and signed out people cannot put stock in; nobody writes the
-- table directly; only the admin sets the alert.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (981, 'Test Pharmacy A', 'pharmacy'), (982, 'Test Pharmacy B', 'pharmacy'),
  (983, 'Test Laboratory', 'laboratory');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000008a1', 'admin-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008a2', 'sales-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008a3', 'store-a@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008b1', 'admin-b@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008c1', 'admin-c@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000008a1', 981, 'Admin A', 'admin-a@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000008a2', 981, 'Sales A', 'sales-a@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000008a3', 981, 'Store A', 'store-a@test.pharmacy', 'store_keeper'),
  ('00000000-0000-0000-0000-0000000008b1', 982, 'Admin B', 'admin-b@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000008c1', 983, 'Admin C', 'admin-c@test.pharmacy', 'admin');
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source)
overriding system value values
  (98101, 981, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy'),
  (98102, 981, 'Zz Bandage', null, 'roll', 'supply', 'standard', 'pharmacy'),
  (98201, 982, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy');


-- ===== 1. Three packs, two dates: two lines, counted right =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a3"}', true);
set local role authenticated;
do $$
begin
  perform public.stock_in(98101,
    '[{"expires_on":"2030-06-30","count":100},{"expires_on":"2030-06-30","count":100},{"expires_on":"2031-01-31","count":100}]');
  if (select array_agg(remaining order by expires_on) from public.stock_batches where medicine_id = 98101)
     is distinct from array[200, 100] then
    raise exception 'FAIL 1: the dates were not kept apart';
  end if;
  if exists (select 1 from public.stock_batches where medicine_id = 98101
             and (received <> remaining or added_by <> auth.uid() or place_id <> 981)) then
    raise exception 'FAIL 1: a line carries the wrong details';
  end if;
end $$;
\echo 'PASS 1: each expiry date is its own line'


-- ===== 2. A double tap, and a save with one wrong line =====
do $$
declare
  wrong text;
begin
  begin
    perform public.stock_in(98101, '[{"expires_on":"2030-06-30","count":200},{"expires_on":"2031-01-31","count":100}]');
    raise exception 'FAIL 2: a double tap was saved twice';
  exception when unique_violation then null;
  end;
  foreach wrong in array array[
    '[{"expires_on":"2032-01-31","count":10},{"expires_on":"2020-01-31","count":10}]',
    '[{"expires_on":"2032-01-31","count":10},{"expires_on":"2033-01-31","count":0}]',
    '[{"expires_on":"2032-01-31","count":10},{"expires_on":"2032-01-31","count":-5}]',
    '[{"expires_on":"2032-01-31","count":10},{"expires_on":null,"count":10}]',
    '[{"expires_on":"2032-01-31","count":10},{"expires_on":"2032-02-28"}]',
    '[{"expires_on":"2032-01-31","count":10},{"expires_on":"2090-02-28","count":10}]',
    '[]', '{}', null
  ] loop
    begin
      perform public.stock_in(98101, wrong::jsonb);
      raise exception 'FAIL 2: saved %', wrong;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  if (select count(*) from public.stock_batches) <> 2 then
    raise exception 'FAIL 2: half of a wrong save stayed';
  end if;
end $$;
\echo 'PASS 2: a double tap, an expired one, no date and no number are refused, whole'


-- ===== 3. A supply may have no date; good until today is still good =====
do $$
begin
  perform public.stock_in(98102, '[{"expires_on":null,"count":12}]');
  perform public.stock_in(98101, jsonb_build_array(jsonb_build_object(
    'expires_on', (now() at time zone 'Africa/Lagos')::date, 'count', 7)));
  if (select count(*) from public.stock_batches) <> 4 then
    raise exception 'FAIL 3: a right line was not saved';
  end if;
end $$;


-- ===== 4. Nobody writes the table directly, nor the alert unless admin =====
do $$
begin
  begin
    insert into public.stock_batches (place_id, medicine_id, received, remaining) values (981, 98102, 5, 5);
    raise exception 'FAIL 4: a line was written directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.stock_batches set remaining = 0;
    raise exception 'FAIL 4: a number was changed directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.stock_batches;
    raise exception 'FAIL 4: a line was deleted';
  exception when insufficient_privilege then null;
  end;
  update public.places set expiry_alert_days = 30;
  if (select expiry_alert_days from public.places) <> 90 then
    raise exception 'FAIL 4: the store keeper changed the alert';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a1"}', true);
set local role authenticated;
do $$
begin
  update public.places set expiry_alert_days = 60;
  if (select expiry_alert_days from public.places) <> 60 then
    raise exception 'FAIL 4: the admin could not change the alert';
  end if;
  begin
    update public.places set expiry_alert_days = 7;
    raise exception 'FAIL 4: a number that is not offered was taken';
  exception when check_violation then null;
  end;
end $$;
reset role;
\echo 'PASS 3 and 4: right lines go in, and only through the door'


-- ===== 5. Who is refused =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a2"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.stock_batches) <> 4 then
    raise exception 'FAIL 5: sales cannot see what is in the store';
  end if;
  begin
    perform public.stock_in(98101, '[{"expires_on":"2032-01-31","count":10}]');
    raise exception 'FAIL 5: sales put stock in';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008b1"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.stock_batches) then
    raise exception 'FAIL 5: another pharmacy sees this store';
  end if;
  begin
    perform public.stock_in(98101, '[{"expires_on":"2032-01-31","count":10}]');
    raise exception 'FAIL 5: another pharmacy added to this store';
  exception when no_data_found then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008c1"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.stock_in(98101, '[{"expires_on":"2032-01-31","count":10}]');
    raise exception 'FAIL 5: a laboratory put stock in';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
begin
  begin
    perform public.stock_in(98101, '[{"expires_on":"2032-01-31","count":10}]');
    raise exception 'FAIL 5: somebody signed out put stock in';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.stock_batches;
    raise exception 'FAIL 5: somebody signed out read the store';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'PASS 5: sales see it but do not add; everybody else is refused'


-- ===== 6. Every line is in the activity log =====
do $$
begin
  if (select count(*) from public.activity_log where table_name = 'stock_batches' and place_id = 981
      and actor_id = '00000000-0000-0000-0000-0000000008a3') <> 4 then
    raise exception 'FAIL 6: the activity log missed a line';
  end if;
end $$;
\echo 'PASS 6: the activity log has every line'

rollback;
