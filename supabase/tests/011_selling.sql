-- =============================================================================
-- 011_selling.sql: tests for prices, selling and taking a barcode off
-- (requests 374 and 384).
--
-- What this proves: an empty price is filled by whoever receives stock and
-- changed only by the admin or the pharmacist, on the record; the seller
-- chooses the expiry date, nearest or not; the stock comes off that date only;
-- the same sale twice sells once; a wrong price, an expired date, too many or
-- a half wrong sale changes nothing; the store keeper, another pharmacy, a
-- laboratory and signed out people are refused; a seller reads only their own
-- sales; nobody writes a sale directly.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (981, 'Test Pharmacy A', 'pharmacy'), (982, 'Test Pharmacy B', 'pharmacy'),
  (983, 'Test Laboratory', 'laboratory');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000008a1', 'pharm-a8@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008a2', 'sales-a8@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008a3', 'store-a8@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008a4', 'sales2-a8@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008b1', 'admin-b8@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000008c1', 'admin-c8@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000008a1', 981, 'Pharmacist A', 'pharm-a8@test.pharmacy', 'pharmacist'),
  ('00000000-0000-0000-0000-0000000008a2', 981, 'Sales A', 'sales-a8@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000008a3', 981, 'Store A', 'store-a8@test.pharmacy', 'store_keeper'),
  ('00000000-0000-0000-0000-0000000008a4', 981, 'Sales Two A', 'sales2-a8@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000008b1', 982, 'Pharmacist B', 'admin-b8@test.pharmacy', 'pharmacist'),
  ('00000000-0000-0000-0000-0000000008c1', 983, 'Admin C', 'admin-c8@test.pharmacy', 'admin');
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source, per_card, per_pack, is_active)
overriding system value values
  (98101, 981, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy', 10, 100, true),
  (98102, 981, 'Zz Gloves', '100', 'box', 'supply', 'standard', 'pharmacy', null, null, true),
  (98103, 981, 'Zz Off', '1 mg', 'tablet', 'medicine', 'standard', 'pharmacy', null, null, false);
insert into public.stock_batches (id, place_id, medicine_id, expires_on, received, remaining, added_by)
overriding system value values
  (981001, 981, 98101, '2035-06-30', 100, 15, '00000000-0000-0000-0000-0000000008a3'),
  (981002, 981, 98101, '2035-06-30', 100, 30, '00000000-0000-0000-0000-0000000008a3'),
  (981003, 981, 98101, '2036-01-31', 100, 100, '00000000-0000-0000-0000-0000000008a3'),
  (981004, 981, 98101, '2020-01-31', 30, 30, '00000000-0000-0000-0000-0000000008a3'),
  (981005, 981, 98102, null, 8, 8, '00000000-0000-0000-0000-0000000008a3'),
  (981006, 981, 98103, '2036-01-31', 8, 8, '00000000-0000-0000-0000-0000000008a3');
insert into public.medicine_barcodes (place_id, medicine_id, code) values (981, 98101, '4006381333931');

create function pg_temp.am(who text) returns void language sql as
$$ select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000008%s"}', who), true) $$;
create function pg_temp.left_in(batch bigint) returns integer language sql as
$$ select remaining from public.stock_batches where id = batch $$;
-- One line for Amoxicillin, from one date.
create function pg_temp.amox(what text, many integer, cost numeric, day text, units integer) returns jsonb language sql as
$$ select jsonb_build_array(jsonb_build_object('medicine_id', 98101, 'sold_as', what, 'count', many, 'price', cost,
     'take', jsonb_build_array(jsonb_build_object('expires_on', day, 'units', units)))) $$;


-- ===== 1. Prices: who fills one, who changes one, and the record =====
set local role authenticated;
do $$
begin
  perform pg_temp.am('a3');
  perform public.set_prices(98101, 60, 500, null);
  perform public.set_prices(98102, 3500.50, null, null);
  -- The same again is not a change.
  perform public.set_prices(98101, 60, null, null);
  begin
    perform public.set_prices(98101, 10, null, 4500);
    raise exception 'FAIL 1: the store keeper changed a price';
  exception when insufficient_privilege then null;
  end;
  if (select price_pack from public.medicines where id = 98101) is not null then
    raise exception 'FAIL 1: a refused save still set a price';
  end if;
  if exists (select 1 from public.price_changes) then
    raise exception 'FAIL 1: the store keeper reads the record of prices';
  end if;
  perform pg_temp.am('a1');
  perform public.set_prices(98101, 70, null, 4500);
  if (select (price_unit, price_card, price_pack) from public.medicines where id = 98101)
     is distinct from (70.00, 500.00, 4500.00) then
    raise exception 'FAIL 1: the prices are not right';
  end if;
  if (select count(*) from public.price_changes where medicine_id = 98101) <> 4
     or not exists (select 1 from public.price_changes where sold_as = 'unit' and was = 60 and now_is = 70
       and changed_by = auth.uid()) then
    raise exception 'FAIL 1: the record of prices is not right';
  end if;
  perform public.set_prices(98101, null, null, 0);
  if (select price_pack from public.medicines where id = 98101) is not null then
    raise exception 'FAIL 1: a price could not be taken away';
  end if;
  begin
    perform public.set_prices(98101, -5, null, null);
    raise exception 'FAIL 1: a price below 0 was let in';
  exception when invalid_parameter_value then null;
  end;
end $$;
\echo 'PASS 1: prices are filled, changed and recorded by the right people'


-- ===== 2. Selling: the seller chooses the date =====
do $$
declare
  one bigint;
  two bigint;
begin
  perform pg_temp.am('a2');
  -- The nearest: 2 cards, across two deliveries of one date. And gloves with no date.
  one := public.make_sale('00000000-0000-4000-8000-000000000001', 'cash',
    pg_temp.amox('card', 2, 500, '2035-06-30', 20) ||
    '[{"medicine_id":98102,"sold_as":"unit","count":2,"price":3500.50,"take":[{"expires_on":null,"units":2}]}]');
  if pg_temp.left_in(981001) <> 0 or pg_temp.left_in(981002) <> 25 or pg_temp.left_in(981005) <> 6 then
    raise exception 'FAIL 2: it did not come off the date that was chosen';
  end if;
  if (select total from public.sales where number = one) <> 8001.00 then
    raise exception 'FAIL 2: the total is not right';
  end if;
  -- The farthest, while the nearest is still there.
  two := public.make_sale('00000000-0000-4000-8000-000000000002', 'pos', pg_temp.amox('unit', 5, 70, '2036-01-31', 5));
  if pg_temp.left_in(981003) <> 95 or pg_temp.left_in(981002) <> 25 then
    raise exception 'FAIL 2: the other date could not be chosen';
  end if;
  if one <> 1 or two <> 2 then raise exception 'FAIL 2: the receipt numbers are not 1 and 2'; end if;
  -- One line from two dates.
  perform public.make_sale('00000000-0000-4000-8000-000000000003', 'transfer',
    '[{"medicine_id":98101,"sold_as":"card","count":3,"price":500,
       "take":[{"expires_on":"2035-06-30","units":25},{"expires_on":"2036-01-31","units":5}]}]');
  if pg_temp.left_in(981002) <> 0 or pg_temp.left_in(981003) <> 90 then
    raise exception 'FAIL 2: two dates in one line are not right';
  end if;
  if (select sum(p.units) from public.sale_parts p join public.sale_lines l on l.id = p.line_id
      where l.medicine_id = 98101) <> 55
     or (select sum(units) from public.sale_lines where medicine_id = 98101) <> 55 then
    raise exception 'FAIL 2: the parts do not add up to what was sold';
  end if;
end $$;
\echo 'PASS 2: the seller chooses the date, and the stock comes off it'


-- ===== 3. The same sale again =====
do $$
begin
  if public.make_sale('00000000-0000-4000-8000-000000000002', 'pos', pg_temp.amox('unit', 5, 70, '2036-01-31', 5)) <> 2
     or pg_temp.left_in(981003) <> 90 or (select count(*) from public.sales) <> 3 then
    raise exception 'FAIL 3: the same sale was made twice';
  end if;
  perform pg_temp.am('a4');
  begin
    perform public.make_sale('00000000-0000-4000-8000-000000000002', 'pos', pg_temp.amox('unit', 5, 70, '2036-01-31', 5));
    raise exception 'FAIL 3: another seller got the answer of a sale';
  exception when insufficient_privilege then null;
  end;
end $$;
\echo 'PASS 3: the same sale twice sells once'


-- ===== 4. What is refused, whole =====
do $$
declare
  wrong record;
  good  jsonb := pg_temp.amox('unit', 1, 70, '2036-01-31', 1);
begin
  perform pg_temp.am('a2');
  for wrong in select * from (values
    ('an old price', good || pg_temp.amox('unit', 1, 60, '2036-01-31', 1), 'cash', '%has changed%'),
    ('no price', good || pg_temp.amox('pack', 1, 4500, '2036-01-31', 100), 'cash', '%no price%'),
    ('an expired date', good || pg_temp.amox('unit', 1, 70, '2020-01-31', 1), 'cash', '%has expired%'),
    ('more than that date has', good || pg_temp.amox('unit', 95, 70, '2036-01-31', 95), 'cash', '%Not enough%'),
    ('a date nobody has', good || pg_temp.amox('unit', 1, 70, '2037-01-31', 1), 'cash', '%Not enough%'),
    ('fewer taken than sold', good || pg_temp.amox('card', 2, 500, '2036-01-31', 10), 'cash', '%Choose the expiry%'),
    ('none', good || pg_temp.amox('unit', 0, 70, '2036-01-31', 0), 'cash', '%not right%'),
    ('below 0', '[{"medicine_id":98101,"sold_as":"unit","count":1,"price":70,"take":[{"expires_on":"2036-01-31","units":2},{"expires_on":"2036-01-31","units":-1}]}]', 'cash', '%not right%'),
    ('one off the list', '[{"medicine_id":98103,"sold_as":"unit","count":1,"price":70,"take":[{"expires_on":"2036-01-31","units":1}]}]', 'cash', '%not on your list%'),
    ('another way to pay', good, 'credit', '%not complete%'),
    ('nothing', '[]', 'cash', '%not complete%')
  ) as w (what, lines, pay, words) loop
    begin
      perform public.make_sale(gen_random_uuid(), wrong.pay, wrong.lines);
      raise exception 'FAIL 4: % was let in', wrong.what;
    exception when others then
      if sqlerrm not like wrong.words then
        raise exception 'FAIL 4: % said %', wrong.what, sqlerrm;
      end if;
    end;
  end loop;
  if pg_temp.left_in(981003) <> 90 or pg_temp.left_in(981004) <> 30 or (select count(*) from public.sales) <> 3 then
    raise exception 'FAIL 4: a refused sale still changed something';
  end if;
end $$;
\echo 'PASS 4: a wrong sale changes nothing'


-- ===== 5. Who reads which sale =====
do $$
begin
  perform pg_temp.am('a4');
  if exists (select 1 from public.sales) or exists (select 1 from public.sale_lines)
     or exists (select 1 from public.sale_parts) then
    raise exception 'FAIL 5: a seller reads another seller''s sales';
  end if;
  perform pg_temp.am('b1');
  if exists (select 1 from public.sales) or exists (select 1 from public.sale_lines)
     or exists (select 1 from public.sale_parts) or exists (select 1 from public.price_changes) then
    raise exception 'FAIL 5: another pharmacy reads the sales';
  end if;
  perform pg_temp.am('a1');
  if (select count(*) from public.sales) <> 3 or (select count(*) from public.sale_lines) <> 4 then
    raise exception 'FAIL 5: the pharmacist does not read all the sales';
  end if;
  -- With a sale of their own, a seller reads that one and nothing of the others.
  perform pg_temp.am('a4');
  perform public.make_sale(gen_random_uuid(), 'cash', pg_temp.amox('unit', 1, 70, '2036-01-31', 1));
  if (select count(*) from public.sales) <> 1 or (select count(*) from public.sale_lines) <> 1
     or (select count(*) from public.sale_parts) <> 1 then
    raise exception 'FAIL 5: a seller reads what others sold, once they have a sale';
  end if;
end $$;
\echo 'PASS 5: a seller reads their own, the pharmacist reads all'


-- ===== 6. Nobody writes them directly =====
do $$
declare
  try text;
begin
  foreach try in array array[
    'update public.sales set total = 1', 'delete from public.sales', 'delete from public.sale_lines',
    'update public.sale_lines set price = 1', 'delete from public.sale_parts', 'delete from public.price_changes',
    'insert into public.sales (place_id, number, sale_key, sold_by, paid_by, total) values (981, 9, gen_random_uuid(), auth.uid(), ''cash'', 1)',
    'update public.medicines set price_unit = 1', 'delete from public.medicine_barcodes'
  ] loop
    begin
      execute try;
      raise exception 'FAIL 6: % was let in', try;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
\echo 'PASS 6: a sale cannot be changed or deleted'


-- ===== 7. Who is refused =====
do $$
declare
  who text;
begin
  foreach who in array array['a3', 'c1'] loop
    perform pg_temp.am(who);
    begin
      perform public.make_sale(gen_random_uuid(), 'cash', pg_temp.amox('unit', 1, 70, '2036-01-31', 1));
      raise exception 'FAIL 7: % sold', who;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform pg_temp.am('b1');
  begin
    perform public.make_sale(gen_random_uuid(), 'cash', pg_temp.amox('unit', 1, 70, '2036-01-31', 1));
    raise exception 'FAIL 7: another pharmacy sold it';
  exception when no_data_found then null;
  end;
  begin
    perform public.set_prices(98101, 1, null, null);
    raise exception 'FAIL 7: another pharmacy set a price';
  exception when no_data_found then null;
  end;
  begin
    perform public.forget_barcode(98101, '4006381333931');
    raise exception 'FAIL 7: another pharmacy took a barcode off';
  exception when no_data_found then null;
  end;
  perform pg_temp.am('a2');
  begin
    perform public.set_prices(98102, null, 5, null);
    raise exception 'FAIL 7: sales set a price';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.forget_barcode(98101, '4006381333931');
    raise exception 'FAIL 7: sales took a barcode off';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare
  door text;
begin
  foreach door in array array['make_sale(uuid, text, jsonb)', 'set_prices(bigint, numeric, numeric, numeric)', 'forget_barcode(bigint, text)'] loop
    if has_function_privilege('anon', 'public.' || door, 'execute')
       or has_function_privilege('anon', 'private.' || door, 'execute') then
      raise exception 'FAIL 7: signed out people may use %', door;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.sales', 'select') or has_table_privilege('anon', 'public.sale_lines', 'select')
     or has_table_privilege('anon', 'public.sale_parts', 'select') or has_table_privilege('anon', 'public.price_changes', 'select') then
    raise exception 'FAIL 7: signed out people read the sales';
  end if;
end $$;
\echo 'PASS 7: the wrong people are refused'


-- ===== 8. A barcode comes off, and the activity log has it all =====
set local role authenticated;
do $$
begin
  perform pg_temp.am('a1');
  perform public.forget_barcode(98101, ' 4006381333931 ');
  if exists (select 1 from public.medicine_barcodes where medicine_id = 98101) then
    raise exception 'FAIL 8: the barcode is still there';
  end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.activity_log where place_id = 981 and table_name = 'sales' and action = 'insert') <> 4
     or not exists (select 1 from public.activity_log where place_id = 981 and table_name = 'medicine_barcodes'
       and action = 'delete' and actor_id = '00000000-0000-0000-0000-0000000008a1')
     or (select count(*) from public.activity_log where place_id = 981 and table_name = 'price_changes') <> 6 then
    raise exception 'FAIL 8: the activity log missed something';
  end if;
end $$;
\echo 'PASS 8: a wrong barcode comes off, and the log has every change'

rollback;
