-- =============================================================================
-- 015_offline_sales.sql: tests for sales made with no internet (request 389).
--
-- What this proves: a late sale keeps its own time and the price paid; sent
-- twice it is one sale; two tills selling the last pack are both kept, and the
-- missing ones are short until somebody who counts the store has checked; other
-- dates are not touched; a price that was never on the list, a pack expired on
-- that day, a wrong size, an admin, another pharmacy and signed out people are
-- refused, and a refused sale changes nothing; a seller does not see the list
-- of what is short.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (971, 'Test Pharmacy A', 'pharmacy'), (972, 'Test Pharmacy B', 'pharmacy');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1', 'owner-a7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007a2', 'sales-a7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007a3', 'admin-a7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007a4', 'sales2-a7@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000007b1', 'owner-b7@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000007a1', 971, 'Owner A', 'owner-a7@test.pharmacy', 'owner'),
  ('00000000-0000-0000-0000-0000000007a2', 971, 'Sales A', 'sales-a7@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000007a3', 971, 'Admin A', 'admin-a7@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000007a4', 971, 'Sales Two A', 'sales2-a7@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000007b1', 972, 'Owner B', 'owner-b7@test.pharmacy', 'owner');
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source, per_card, per_pack, is_active, price_pack, price_card)
overriding system value values
  (97101, 971, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy', 10, 100, true, 4500, 500);
insert into public.stock_batches (id, place_id, medicine_id, expires_on, received, remaining, added_by)
overriding system value values
  (971001, 971, 97101, '2035-06-30', 100, 100, '00000000-0000-0000-0000-0000000007a1'),
  (971002, 971, 97101, '2036-01-31', 100, 100, '00000000-0000-0000-0000-0000000007a1');

create function pg_temp.am(who text) returns void language sql as
$$ select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000007%s"}', who), true) $$;
create function pg_temp.pack(cost numeric, day text, units integer, many integer default 1) returns jsonb language sql as
$$ select jsonb_build_array(jsonb_build_object('medicine_id', 97101, 'sold_as', 'pack', 'count', many, 'price', cost,
     'take', jsonb_build_array(jsonb_build_object('expires_on', day, 'units', units)))) $$;
create function pg_temp.key(n integer) returns uuid language sql as
$$ select format('00000000-0000-0000-0000-00000000f0%s', lpad(n::text, 2, '0'))::uuid $$;
set local role authenticated;


-- ===== 1. The last pack, sold by two tills; then the first one sent again =====
do $$
declare
  first jsonb; again jsonb; second jsonb;
begin
  perform pg_temp.am('a2');
  first := public.send_late_sale(pg_temp.key(1), 'cash', pg_temp.pack(4500, '2035-06-30', 100), now() - interval '3 hours');
  if first ->> 'short' <> 'false' then raise exception 'FAIL 1: the first is not short: %', first; end if;
  again := public.send_late_sale(pg_temp.key(1), 'cash', pg_temp.pack(4500, '2035-06-30', 100), now());
  if again <> first then raise exception 'FAIL 1: sent twice: % then %', first, again; end if;
  if (select count(*) from public.sales) <> 1 then raise exception 'FAIL 1: two sales'; end if;
  if not exists (select 1 from public.sales s where s.total = 4500 and s.arrived_at = now()
                 and s.created_at = now() - interval '3 hours') then
    raise exception 'FAIL 1: its own time and total';
  end if;
  perform pg_temp.am('a4');
  second := public.send_late_sale(pg_temp.key(2), 'pos', pg_temp.pack(4500, '2035-06-30', 100), now() - interval '2 hours');
  if second ->> 'short' <> 'true' then raise exception 'FAIL 1: not short: %', second; end if;
  if (select count(*) from public.sales) <> 1 then raise exception 'FAIL 1: the second is not kept'; end if;
  if (select count(*) from public.stock_short) <> 0 then raise exception 'FAIL 1: a seller sees what is short'; end if;
  begin
    perform public.send_late_sale(pg_temp.key(1), 'cash', pg_temp.pack(4500, '2035-06-30', 100), now());
    raise exception 'FAIL 1: somebody else''s sale';
  exception when insufficient_privilege then null;
  end;
end $$;


-- ===== 2. What is short, and checking it =====
do $$
begin
  perform pg_temp.am('a2');
  begin
    perform public.short_checked(97101);
    raise exception 'FAIL 2: a seller checked it';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.am('b1');
  perform public.short_checked(97101);
  if (select count(*) from public.stock_short) <> 0 then raise exception 'FAIL 2: another pharmacy sees it'; end if;
  perform pg_temp.am('a1');
  if not exists (select 1 from public.stock_short x where x.medicine_id = 97101 and x.units = 100
                 and x.expires_on = '2035-06-30' and x.checked_at is null) then
    raise exception 'FAIL 2: 100 are short, and still to be checked';
  end if;
  if (select remaining from public.stock_batches where id = 971002) <> 100 then
    raise exception 'FAIL 2: another date was touched';
  end if;
  perform public.short_checked(97101);
  if not exists (select 1 from public.stock_short x where x.checked_at is not null
                 and x.checked_by = '00000000-0000-0000-0000-0000000007a1') then
    raise exception 'FAIL 2: not checked';
  end if;
end $$;


-- ===== 3. The price paid: an old one is kept, one never on the list is not =====
do $$
begin
  perform pg_temp.am('a1');
  perform public.set_prices(97101, null, null, 5000);
  perform pg_temp.am('a2');
  perform public.send_late_sale(pg_temp.key(3), 'cash', pg_temp.pack(4500, '2036-01-31', 40, 2), now() - interval '1 day');
  if not exists (select 1 from public.sale_lines l where l.units = 40 and l.price = 4500 and l.amount = 9000) then
    raise exception 'FAIL 3: the old price, or the old pack size, was not kept';
  end if;
  begin
    perform public.send_late_sale(pg_temp.key(4), 'cash', pg_temp.pack(10, '2036-01-31', 10), now());
    raise exception 'FAIL 3: a price nobody set';
  exception when invalid_parameter_value then null;
  end;
end $$;


-- ===== 4. What is refused changes nothing =====
do $$
declare
  test record;
begin
  perform pg_temp.am('a2');
  for test in
    select * from (values
      ('expired that day', pg_temp.pack(5000, '2020-01-31', 10), 'cash'),
      ('packs of two sizes', pg_temp.pack(5000, '2036-01-31', 15, 2), 'cash'),
      ('no way to pay', pg_temp.pack(5000, '2036-01-31', 10), 'free'),
      ('nothing in it', '[]'::jsonb, 'cash')
    ) as t (words, lines, paid)
  loop
    begin
      perform public.send_late_sale(pg_temp.key(5), test.paid, test.lines, now());
      raise exception 'FAIL 4: %', test.words;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  -- A clock years ahead: never in the future.
  perform public.send_late_sale(pg_temp.key(6), 'cash', pg_temp.pack(5000, '2036-01-31', 10), now() + interval '3 years');
  if exists (select 1 from public.sales s where s.created_at > now()) then
    raise exception 'FAIL 4: a sale in the future';
  end if;
  perform pg_temp.am('a3');
  begin
    perform public.send_late_sale(pg_temp.key(7), 'cash', pg_temp.pack(5000, '2036-01-31', 10), now());
    raise exception 'FAIL 4: an admin sold';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.am('b1');
  begin
    perform public.send_late_sale(pg_temp.key(8), 'cash', pg_temp.pack(5000, '2036-01-31', 10), now());
    raise exception 'FAIL 4: another pharmacy''s medicine';
  exception when no_data_found then null;
  end;
end $$;
reset role;
do $$
begin
  -- 100 less 40 and 10. Four sales: 1, 2, 3 and 6.
  if (select remaining from public.stock_batches where id = 971002) <> 50 then
    raise exception 'FAIL 4: the stock is %', (select remaining from public.stock_batches where id = 971002);
  end if;
  if (select count(*) from public.sales where place_id = 971) <> 4 then raise exception 'FAIL 4: the sales'; end if;
  if (select count(*) from public.activity_log where place_id = 971 and table_name = 'stock_short') <> 2 then
    raise exception 'FAIL 4: short, and checked, are not both on the record';
  end if;
  if has_function_privilege('anon', 'public.send_late_sale(uuid, text, jsonb, timestamptz)', 'execute')
     or has_function_privilege('anon', 'public.short_checked(bigint)', 'execute')
     or has_table_privilege('authenticated', 'public.stock_short', 'insert, update, delete') then
    raise exception 'FAIL 4: a door is open';
  end if;
end $$;

rollback;
\echo '015_offline_sales: all passed'
