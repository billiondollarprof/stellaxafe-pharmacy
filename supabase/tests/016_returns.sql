-- =============================================================================
-- 016_returns.sql: tests for returns (request 390).
--
-- What this proves: the money is what was paid; the first sale is never
-- changed; sent twice it is one return; never more than was sold; back on the
-- shelf under its own date, or not at all; the seller, the store owner, or the
-- admin when there is no store owner, and nobody else; the place's own time;
-- changed for another, both halves or neither; the charts go down; a seller
-- still cannot add stock.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (981, 'Test Pharmacy A', 'pharmacy'), (982, 'Test Pharmacy B', 'pharmacy');
insert into auth.users (id, email)
select format('00000000-0000-0000-0000-0000000008%s', w)::uuid, w || '-8@test.pharmacy'
from unnest(array['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3']) as w;
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000008a1', 981, 'Owner A', 'a1-8@test.pharmacy', 'owner'),
  ('00000000-0000-0000-0000-0000000008a2', 981, 'Sales A', 'a2-8@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000008a3', 981, 'Admin A', 'a3-8@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000008a4', 981, 'Sales Two A', 'a4-8@test.pharmacy', 'sales'),
  -- Pharmacy B has no store owner.
  ('00000000-0000-0000-0000-0000000008b1', 982, 'Admin B', 'b1-8@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000008b2', 982, 'Sales B', 'b2-8@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000008b3', 982, 'Pharmacist B', 'b3-8@test.pharmacy', 'pharmacist');
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source, per_card, per_pack, is_active, price_pack, price_card)
overriding system value values
  (98101, 981, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy', 10, 100, true, 4500, 500),
  (98102, 981, 'Zz Paracetamol', '500 mg', 'tablet', 'medicine', 'standard', 'pharmacy', 10, 100, true, 1000, 100),
  (98201, 982, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy', 10, 100, true, 4500, 500);
insert into public.stock_batches (id, place_id, medicine_id, expires_on, received, remaining)
overriding system value values
  (981001, 981, 98101, '2035-06-30', 30, 30), (981002, 981, 98101, '2036-01-31', 100, 100),
  (981003, 981, 98102, '2035-06-30', 1000, 1000), (982001, 982, 98201, '2035-06-30', 100, 100);

create function pg_temp.am(who text) returns void language sql as
$$ select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000008%s"}', who), true) $$;
create function pg_temp.key(n integer) returns uuid language sql as
$$ select format('00000000-0000-0000-0000-00000000e%s', lpad(n::text, 3, '0'))::uuid $$;
create function pg_temp.cards(med bigint, many integer, cost numeric, take jsonb) returns jsonb language sql as
$$ select jsonb_build_array(jsonb_build_object('medicine_id', med, 'sold_as', 'card', 'count', many, 'price', cost, 'take', take)) $$;
create function pg_temp.off(day text, n integer) returns jsonb language sql as
$$ select jsonb_build_object('expires_on', day, 'units', n) $$;
create function pg_temp.back(line bigint, many integer, shelf boolean, take jsonb default null) returns jsonb language sql as
$$ select jsonb_build_array(jsonb_build_object('line_id', line, 'count', many, 'reason', 'Wrong medicine', 'to_shelf', shelf, 'take', take)) $$;
-- The sale made with that key, and its first line, whoever is asking.
create function pg_temp.sale(n integer) returns bigint language sql security definer as
$$ select id from public.sales where sale_key = pg_temp.key(n) $$;
create function pg_temp.line(n integer) returns bigint language sql security definer as
$$ select min(l.id) from public.sale_lines l where l.sale_id = pg_temp.sale(n) $$;
-- Tries it, and answers the kind of refusal, or 'saved'.
create function pg_temp.try(k integer, n integer, items jsonb, given text default 'cash', new_one jsonb default null)
returns text language plpgsql as $$
begin
  perform public.save_return(pg_temp.key(k), pg_temp.sale(n), items, given, new_one);
  return 'saved';
exception when others then return sqlstate;
end $$;
create function pg_temp.held(med bigint, day date) returns bigint language sql security definer as
$$ select coalesce(sum(remaining), 0) from public.stock_batches where medicine_id = med and expires_on = day $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;


-- ===== 1. 5 cards off two dates; one comes back, twice sent =====
do $$
declare
  first jsonb; again jsonb;
begin
  perform pg_temp.am('a2');
  perform public.make_sale(pg_temp.key(1), 'cash', pg_temp.cards(98101, 5, 500,
    jsonb_build_array(pg_temp.off('2035-06-30', 30), pg_temp.off('2036-01-31', 20))));
  -- The price goes up afterwards: the customer gets back what they paid.
  perform pg_temp.am('a1');
  perform public.set_prices(98101, null, 700, null);
  perform pg_temp.am('a2');
  first := public.save_return(pg_temp.key(101), pg_temp.sale(1),
    pg_temp.back(pg_temp.line(1), 1, true, jsonb_build_array(pg_temp.off('2036-01-31', 10))), 'transfer');
  again := public.save_return(pg_temp.key(101), pg_temp.sale(1),
    pg_temp.back(pg_temp.line(1), 1, true, jsonb_build_array(pg_temp.off('2036-01-31', 10))), 'transfer');
  if first <> again or (first ->> 'given')::numeric <> 500 then raise exception 'FAIL 1: % then %', first, again; end if;
  if (select count(*) from public.returns) <> 1 then raise exception 'FAIL 1: two returns'; end if;
  if pg_temp.held(98101, '2036-01-31') <> 90 or pg_temp.held(98101, '2035-06-30') <> 0 then
    raise exception 'FAIL 1: the shelf';
  end if;
  if (select total from public.sales where id = pg_temp.sale(1)) <> 2500 then raise exception 'FAIL 1: the sale changed'; end if;
  if (select r.given_by from public.returns r) <> 'transfer' then raise exception 'FAIL 1: how it went back'; end if;
  if (select array_agg(x) from public.return_reasons() x) <> array['Wrong medicine'] then raise exception 'FAIL 1: reasons'; end if;
end $$;


-- ===== 2. Never more than was sold, or under another date =====
do $$
declare
  test record;
  l bigint := pg_temp.line(1);
begin
  for test in
    select * from (values
      ('5 when 4 are left', pg_temp.back(l, 5, false), 'cash', '22023'),
      ('3 and 2 together', pg_temp.back(l, 3, false) || pg_temp.back(l, 2, false), 'cash', '22023'),
      ('none', pg_temp.back(l, 0, false), 'cash', '22023'),
      ('less than none', pg_temp.back(l, 1, false) || pg_temp.back(l, -1, false), 'cash', '22023'),
      ('20 of a date with 10 left', pg_temp.back(l, 2, true, jsonb_build_array(pg_temp.off('2036-01-31', 20))), 'cash', '22023'),
      ('a date it was not sold with', pg_temp.back(l, 1, true, jsonb_build_array(pg_temp.off('2037-01-31', 10))), 'cash', '22023'),
      ('the units do not add up', pg_temp.back(l, 1, true, jsonb_build_array(pg_temp.off('2035-06-30', 9))), 'cash', '22023'),
      ('the shelf with no date', pg_temp.back(l, 1, true), 'cash', '22023'),
      ('no way to give it back', pg_temp.back(l, 1, false), null, '22023'),
      ('the POS machine', pg_temp.back(l, 1, false), 'pos', '23514'),
      ('no reason', jsonb_build_array(jsonb_build_object('line_id', l, 'count', 1, 'to_shelf', false)), 'cash', '22023'),
      ('nothing in it', '[]'::jsonb, 'cash', '22023'),
      ('a medicine not in the sale', pg_temp.back(l, 1, false) || pg_temp.back(1, 1, false), 'cash', 'P0002')
    ) as t (words, items, given, answer)
  loop
    if pg_temp.try(102, 1, test.items, test.given) <> test.answer then
      raise exception 'FAIL 2: %: %', test.words, pg_temp.try(102, 1, test.items, test.given);
    end if;
  end loop;
  -- Not to be sold again: the shelf stays as it is.
  if pg_temp.try(103, 1, pg_temp.back(l, 4, false)) <> 'saved' then raise exception 'FAIL 2: the other 4'; end if;
  if pg_temp.held(98101, '2035-06-30') <> 0 or pg_temp.held(98101, '2036-01-31') <> 90 then raise exception 'FAIL 2: on the shelf'; end if;
  if pg_temp.try(104, 1, pg_temp.back(l, 1, false)) <> '22023' then raise exception 'FAIL 2: a sixth card'; end if;
  -- All 5 came back: nothing sold today.
  if (public.sales_insight('week') -> 'steps' -> 6 ->> 'total')::numeric <> 0
     or public.sales_insight('week') -> 'best' <> '[]' then
    raise exception 'FAIL 2: the chart: %', public.sales_insight('week');
  end if;
end $$;


-- ===== 3. Who may take it back =====
do $$
declare
  one jsonb := jsonb_build_array(pg_temp.off('2035-06-30', 20));
begin
  perform pg_temp.am('a2');
  perform public.make_sale(pg_temp.key(3), 'cash', pg_temp.cards(98102, 2, 100, one));
  perform pg_temp.am('a4');
  if pg_temp.try(105, 3, pg_temp.back(pg_temp.line(3), 1, false)) <> '42501' then raise exception 'FAIL 3: another seller'; end if;
  if (select count(*) from public.returns) <> 0 then raise exception 'FAIL 3: another seller reads them'; end if;
  perform pg_temp.am('a3');
  if pg_temp.try(105, 3, pg_temp.back(pg_temp.line(3), 1, false)) <> '42501' then raise exception 'FAIL 3: the admin beside a store owner'; end if;
  perform pg_temp.am('b1');
  if pg_temp.try(105, 3, pg_temp.back(pg_temp.line(3), 1, false)) <> 'P0002' then raise exception 'FAIL 3: another pharmacy'; end if;
  perform pg_temp.am('a1');
  if pg_temp.try(105, 3, pg_temp.back(pg_temp.line(3), 1, false)) <> 'saved' then raise exception 'FAIL 3: the store owner'; end if;
  perform pg_temp.am('a2');
  if pg_temp.try(105, 3, pg_temp.back(pg_temp.line(3), 1, false)) <> '42501' then raise exception 'FAIL 3: somebody else''s key'; end if;

  -- No store owner: the admin may, another role may not.
  perform pg_temp.am('b2');
  perform public.make_sale(pg_temp.key(4), 'cash', pg_temp.cards(98201, 2, 500, one));
  perform pg_temp.am('b3');
  if pg_temp.try(106, 4, pg_temp.back(pg_temp.line(4), 1, false)) <> '42501' then raise exception 'FAIL 3: a pharmacist'; end if;
  perform pg_temp.am('b1');
  if pg_temp.try(106, 4, pg_temp.back(pg_temp.line(4), 1, false)) <> 'saved' then raise exception 'FAIL 3: the admin with no store owner'; end if;
end $$;


-- ===== 4. Changed for another =====
do $$
declare
  answer jsonb;
  change jsonb := jsonb_build_object('sale_key', pg_temp.key(6), 'paid_by', 'pos', 'lines',
    pg_temp.cards(98101, 1, 700, jsonb_build_array(pg_temp.off('2036-01-31', 10))));
  l bigint;
begin
  perform pg_temp.am('a4');
  perform public.make_sale(pg_temp.key(5), 'cash', pg_temp.cards(98102, 9, 100, jsonb_build_array(pg_temp.off('2035-06-30', 90))));
  l := pg_temp.line(5);
  -- A wrong price in the new sale: neither half is kept.
  if pg_temp.try(107, 5, pg_temp.back(l, 2, false), null,
      jsonb_set(change, '{lines,0,price}', '1')) <> '22023'
     or exists (select 1 from public.returns r where r.sale_id = pg_temp.sale(5)) then
    raise exception 'FAIL 4: half a change was kept';
  end if;
  -- A sale that is already saved cannot be paid for by a return.
  if pg_temp.try(107, 5, pg_temp.back(l, 2, false), null, jsonb_set(change, '{sale_key}', to_jsonb(pg_temp.key(5)))) <> '23505' then
    raise exception 'FAIL 4: an old sale';
  end if;
  -- 200 back, 700 for the new one: the customer pays 500 more.
  answer := public.save_return(pg_temp.key(107), pg_temp.sale(5), pg_temp.back(l, 2, false), null, change);
  if (answer ->> 'used')::numeric <> 200 or (answer ->> 'given')::numeric <> 0 or answer ->> 'sale_number' is null then
    raise exception 'FAIL 4: pays more: %', answer;
  end if;
  if answer <> public.save_return(pg_temp.key(107), pg_temp.sale(5), pg_temp.back(l, 2, false), null, change) then
    raise exception 'FAIL 4: sent twice';
  end if;
  -- 700 back, 100 for the new one: 600 goes back, and somebody says how.
  change := jsonb_build_object('sale_key', pg_temp.key(7), 'paid_by', 'cash', 'lines',
    pg_temp.cards(98102, 1, 100, jsonb_build_array(pg_temp.off('2035-06-30', 10))));
  l := pg_temp.line(6);
  if pg_temp.try(108, 6, pg_temp.back(l, 1, false), null, change) <> '22023' then raise exception 'FAIL 4: how the 600 goes back'; end if;
  answer := public.save_return(pg_temp.key(108), pg_temp.sale(6), pg_temp.back(l, 1, false), 'cash', change);
  if (answer ->> 'used')::numeric <> 100 or (answer ->> 'given')::numeric <> 600 then raise exception 'FAIL 4: gets some back: %', answer; end if;
end $$;


-- ===== 5. The place's own time =====
do $$
begin
  perform pg_temp.am('a4');
  perform public.send_late_sale(pg_temp.key(8), 'cash', pg_temp.cards(98102, 2, 100,
    jsonb_build_array(pg_temp.off('2035-06-30', 20))), now() - interval '23 hours 59 minutes');
  perform public.send_late_sale(pg_temp.key(9), 'cash', pg_temp.cards(98102, 2, 100,
    jsonb_build_array(pg_temp.off('2035-06-30', 20))), now() - interval '24 hours 1 minute');
  if pg_temp.try(109, 9, pg_temp.back(pg_temp.line(9), 1, false)) <> '22023' then raise exception 'FAIL 5: after 24 hours'; end if;
  if pg_temp.try(110, 8, pg_temp.back(pg_temp.line(8), 1, false)) <> 'saved' then raise exception 'FAIL 5: before 24 hours'; end if;
  -- A seller cannot change the time; the store owner can.
  update public.places set return_minutes = 0 where id = 981;
  if (select return_minutes from public.places where id = 981) <> 1440 then raise exception 'FAIL 5: a seller changed the time'; end if;
  perform pg_temp.am('a1');
  update public.places set return_minutes = 60 where id = 981;
  perform pg_temp.am('a4');
  if pg_temp.try(111, 8, pg_temp.back(pg_temp.line(8), 1, false)) <> '22023' then raise exception 'FAIL 5: after 1 hour'; end if;
  if pg_temp.try(112, 5, pg_temp.back(pg_temp.line(5), 1, false)) <> 'saved' then raise exception 'FAIL 5: within 1 hour'; end if;
  perform pg_temp.am('a1');
  update public.places set return_minutes = 0 where id = 981;
  perform pg_temp.am('a4');
  if pg_temp.try(113, 5, pg_temp.back(pg_temp.line(5), 1, false)) <> '22023' then raise exception 'FAIL 5: no returns here'; end if;
end $$;


-- ===== 6. Sold with no internet when the store had none; then expired =====
do $$
begin
  perform pg_temp.am('b2');
  perform public.send_late_sale(pg_temp.key(10), 'cash', pg_temp.cards(98201, 10, 500,
    jsonb_build_array(pg_temp.off('2035-06-30', 100))), now());
  -- 80 were there and 20 were short. All 100 may go back under that date.
  if pg_temp.try(114, 10, pg_temp.back(pg_temp.line(10), 10, true, jsonb_build_array(pg_temp.off('2035-06-30', 100)))) <> 'saved'
     or pg_temp.held(98201, '2035-06-30') <> 100 then
    raise exception 'FAIL 6: short ones going back: %', pg_temp.held(98201, '2035-06-30');
  end if;
  perform public.make_sale(pg_temp.key(11), 'cash', pg_temp.cards(98201, 1, 500, jsonb_build_array(pg_temp.off('2035-06-30', 10))));
end $$;
reset role;
-- The pack expired in the meantime.
update public.stock_batches set expires_on = '2020-01-31' where medicine_id = 98201;
set local role authenticated;
do $$
begin
  if pg_temp.try(115, 11, pg_temp.back(pg_temp.line(11), 1, true, jsonb_build_array(pg_temp.off('2020-01-31', 10)))) <> '22023' then
    raise exception 'FAIL 6: an expired one on the shelf';
  end if;
  if pg_temp.try(115, 11, pg_temp.back(pg_temp.line(11), 1, false)) <> 'saved' then raise exception 'FAIL 6: an expired one taken back'; end if;
end $$;


-- ===== 7. No other door =====
do $$
begin
  perform pg_temp.am('b2');
  begin
    perform public.stock_in(98201, '[{"expires_on": "2035-06-30", "count": 5}]');
    raise exception 'FAIL 7: a seller added stock';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  begin
    perform pg_temp.am('b2');
    insert into public.stock_batches (place_id, medicine_id, expires_on, received, remaining) values (982, 98201, '2035-06-30', 5, 5);
    raise exception 'FAIL 7: the rule on the table is gone';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('anon', 'public.save_return(uuid, bigint, jsonb, text, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.return_reasons()', 'execute')
     or has_table_privilege('authenticated', 'public.returns', 'insert, update, delete')
     or has_table_privilege('authenticated', 'public.return_lines', 'insert, update, delete')
     or has_table_privilege('authenticated', 'public.return_parts', 'insert, update, delete')
     or has_table_privilege('authenticated', 'public.stock_batches', 'insert, update, delete')
     or has_table_privilege('anon', 'public.returns', 'select') then
    raise exception 'FAIL 7: a door is open';
  end if;
  if (select count(*) from public.activity_log where table_name = 'returns' and action = 'insert')
     <> (select count(*) from public.returns) then
    raise exception 'FAIL 7: a return is not on the record';
  end if;
end $$;

rollback;
\echo '016_returns: all passed'
