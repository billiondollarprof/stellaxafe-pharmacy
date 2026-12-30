-- =============================================================================
-- 013_sales_insight.sql: tests for the numbers behind the charts (request 388).
--
-- What this proves: a week has 7 days with the quiet ones at 0; a seller counts
-- only their own sales; the pharmacist and the admin count everybody's; nothing
-- comes from another place; the day turns at midnight in Nigeria; the best
-- sellers are the 5 biggest, the biggest first.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (981, 'Test Pharmacy A', 'pharmacy'), (982, 'Test Pharmacy B', 'pharmacy'), (983, 'Test Lab', 'laboratory');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000008' || who)::uuid, who || '-8@test.pharmacy'
from unnest(array['a1', 'a2', 'a3', 'b1', 'c1']) as who;
insert into public.staff (id, place_id, full_name, email, role)
select ('00000000-0000-0000-0000-0000000008' || p.who)::uuid, p.place, 'Person ' || p.who,
       p.who || '-8@test.pharmacy', p.role::public.staff_role
from (values ('a1', 981, 'pharmacist'), ('a2', 981, 'sales'), ('a3', 981, 'admin'),
             ('b1', 982, 'pharmacist'), ('c1', 983, 'admin')) as p (who, place, role);
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source)
overriding system value
select 98100 + n, 981, 'Zz Medicine ' || n, null, 'tablet', 'medicine', 'standard', 'pharmacy'
from generate_series(1, 7) as n;
insert into public.medicines (id, place_id, name, unit, kind, status, source) overriding system value
values (98201, 982, 'Zz Other place', 'tablet', 'medicine', 'standard', 'pharmacy');

-- One sale of one medicine, at an hour in Nigeria so many days ago.
create function pg_temp.sold(place bigint, who text, med bigint, amount numeric, days integer, at_hour text)
returns void language plpgsql as $$
declare made bigint;
begin
  insert into public.sales (place_id, number, sale_key, sold_by, paid_by, total, created_at)
  values (place, (select coalesce(max(number), 0) + 1 from public.sales where place_id = place),
          gen_random_uuid(), ('00000000-0000-0000-0000-0000000008' || who)::uuid, 'cash', amount,
          (((now() at time zone 'Africa/Lagos')::date - days)::text || ' ' || at_hour)::timestamp
            at time zone 'Africa/Lagos')
  returning id into made;
  insert into public.sale_lines (sale_id, medicine_id, sold_as, count, units, price, amount)
  values (made, med, 'unit', 1, 1, amount, amount);
end $$;
select pg_temp.sold(981, 'a1', 98101, 1000, 0, '00:30'),   -- half past midnight today
       pg_temp.sold(981, 'a2', 98102, 300, 0, '00:10'),
       pg_temp.sold(981, 'a2', 98102, 50, 1, '23:50'),     -- ten to midnight yesterday
       pg_temp.sold(981, 'a1', 98103, 7000, 6, '00:01'),   -- the first minute of the week
       pg_temp.sold(981, 'a1', 98104, 40000, 7, '23:59'),  -- the minute before it
       pg_temp.sold(981, 'a1', 98105, 5, 2, '12:00'), pg_temp.sold(981, 'a1', 98106, 6, 2, '12:00'),
       pg_temp.sold(981, 'a1', 98107, 7, 2, '12:00'),
       pg_temp.sold(982, 'b1', 98201, 900000, 0, '00:05');

create function pg_temp.am(who text) returns void language sql as
$$ select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000008%s"}', who), true) $$;

set local role authenticated;
do $$
declare answer jsonb; who text;
begin
  -- ===== 1. Everybody's week =====
  foreach who in array array['a1', 'a3'] loop
    perform pg_temp.am(who);
    answer := public.sales_insight('week');
    if (select array_agg((one ->> 'total')::numeric) from jsonb_array_elements(answer -> 'steps') as one)
       is distinct from array[7000, 0, 0, 0, 18, 50, 1300]::numeric[] then
      raise exception 'FAIL 1: the week is wrong for %: %', who, answer -> 'steps';
    end if;
    if (answer #>> '{steps,6,sales}')::int <> 2 then raise exception 'FAIL 1: today is not 2 sales'; end if;
    if (select array_agg(one ->> 'name') from jsonb_array_elements(answer -> 'best') as one)
       is distinct from array['Zz Medicine 3', 'Zz Medicine 1', 'Zz Medicine 2', 'Zz Medicine 7', 'Zz Medicine 6'] then
      raise exception 'FAIL 1: the best sellers are wrong: %', answer -> 'best';
    end if;
  end loop;

  -- ===== 2. A seller: only their own =====
  perform pg_temp.am('a2');
  answer := public.sales_insight('week');
  if (select sum((one ->> 'total')::numeric) from jsonb_array_elements(answer -> 'steps') as one) <> 350
     or jsonb_array_length(answer -> 'best') <> 1 then
    raise exception 'FAIL 2: a seller counted somebody else''s sales: %', answer;
  end if;

  -- ===== 3. The other periods =====
  perform pg_temp.am('a1');
  if jsonb_array_length(public.sales_insight('month') -> 'steps') <> 30
     or jsonb_array_length(public.sales_insight('year') -> 'steps') <> 12
     or jsonb_array_length(public.sales_insight('five_years') -> 'steps') <> 5 then
    raise exception 'FAIL 3: a period has the wrong number of steps';
  end if;
  foreach who in array array['month', 'five_years'] loop
    if (select sum((one ->> 'total')::numeric) from jsonb_array_elements(public.sales_insight(who) -> 'steps') as one)
       <> 48368 then
      raise exception 'FAIL 3: % does not add up', who;
    end if;
  end loop;

  -- ===== 4. Refused =====
  begin
    perform public.sales_insight('for ever'); raise exception 'FAIL 4: a made up period was answered';
  exception when invalid_parameter_value then null; end;
  perform pg_temp.am('c1');
  begin
    perform public.sales_insight('week'); raise exception 'FAIL 4: a laboratory got sales';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.sales_insight(text)', 'execute') then
    raise exception 'FAIL 4: somebody not signed in may ask';
  end if;
end $$;
\echo 'PASS: the charts count the right sales, for the right person'
rollback;
