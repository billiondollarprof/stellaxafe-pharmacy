-- =============================================================================
-- ops/testing/sample-sales.sql: about 4 months of made up sales, so the charts
-- on Home have something to show.
--
-- Why: request 388 (Anthony, 2026-12-30): "Since this is a testing site... let
-- it look like we've done something there a little bit, so that we can have the
-- chart appear."
--
-- In every pharmacy on testing that has somebody who sells and the 10 sample
-- medicines (samples.sql). Nothing comes off the stock. The receipts are in the
-- order of the days, so real test sales get a higher number than before.
--
-- Safe to run twice: a pharmacy that already has them is left.
--
-- Never: run it on live. scripts/testing-samples.sh only knows testing.
-- =============================================================================

-- Made up sales do not fill the activity log.
alter table public.sales disable trigger sales_activity;

-- ===== 1. When: 3 to 10 sales a day, fewer on Sunday, a little more each month =====
create temp table sample_sales as
with places as (
  select p.id as place_id,
         array(select s.id from public.staff s
               where s.place_id = p.id and s.is_active and s.role in ('owner', 'pharmacist', 'sales')
               order by s.created_at) as sellers
  from public.places p
  where p.kind = 'pharmacy' and p.is_active
    and exists (select 1 from public.medicines m where m.place_id = p.id and m.is_active and m.price_pack is not null)
    and not exists (select 1 from public.sales s
                    where s.place_id = p.id and s.sale_key = md5('sample ' || p.id || ' 0 1')::uuid)
), days as (
  select back, (now() at time zone 'Africa/Lagos')::date - back as day from generate_series(0, 119) as back
)
select p.place_id, md5('sample ' || p.place_id || ' ' || d.back || ' ' || n)::uuid as sale_key,
       p.sellers[1 + (random() * 1000)::int % cardinality(p.sellers)] as sold_by,
       (array['cash', 'cash', 'transfer', 'transfer', 'transfer', 'pos', 'pos'])[1 + (random() * 1000)::int % 7] as paid_by,
       -- Between 8 in the morning and 8 at night. The first one is always early.
       (d.day + time '08:00' + case when n = 1 then interval '5 minutes' else random() * interval '12 hours' end)
         at time zone 'Africa/Lagos' as created_at,
       1 + (random() * random() * 3)::int as lines
from places p
cross join days d
cross join lateral generate_series(
  1, 3 + (random() * 4)::int + (120 - d.back) / 40 - case when extract(dow from d.day) = 0 then 2 else 0 end) as n
where cardinality(p.sellers) > 0;
delete from sample_sales where created_at > now();

-- ===== 2. What was in each: 1 to 3 of the medicines that have a price =====
create temp table sample_lines as
select w.place_id, w.sale_key, w.medicine_id, w.sold_as, w.count,
       w.count * w.size as units, w.price, w.price * w.count as amount
from (
  select s.place_id, s.sale_key, s.lines, m.medicine_id, m.sold_as, m.size, m.price,
         1 + (random() * random() * 2.4)::int as count,
         -- The first medicines on the list sell most. One line for each medicine.
         row_number() over (partition by s.place_id, s.sale_key order by random() * m.place_on_list) as pick
  from sample_sales s
  cross join lateral (
    select distinct on (m.id) m.id as medicine_id, v.sold_as, v.size, v.price,
           1 + (m.id + 3) % 7 as place_on_list
    from public.medicines m
    cross join lateral (values ('unit', 1, m.price_unit), ('card', m.per_card, m.price_card),
                               ('pack', m.per_pack, m.price_pack)) as v (sold_as, size, price)
    where m.place_id = s.place_id and m.is_active and v.price is not null and v.size is not null
      -- A single tablet is rare; a bottle is always sold whole.
      and (v.sold_as <> 'unit' or m.price_card is null and m.price_pack is null)
    order by m.id, md5(s.sale_key::text || m.id || v.sold_as)
  ) as m
) as w
where w.pick <= w.lines;

-- ===== 3. Put them in, the oldest first =====
-- Room for the new numbers: the sales already there move up, in two steps, so
-- two never have the same number on the way.
update public.sales s set number = s.number + 1000000
where s.place_id in (select place_id from sample_sales);
insert into public.sales (place_id, number, sale_key, sold_by, paid_by, total, created_at)
select s.place_id, row_number() over (partition by s.place_id order by s.created_at), s.sale_key, s.sold_by, s.paid_by,
       (select sum(l.amount) from sample_lines l where l.sale_key = s.sale_key), s.created_at
from sample_sales s
where exists (select 1 from sample_lines l where l.sale_key = s.sale_key);
update public.sales s
set number = s.number - 1000000
             + (select count(*) from sample_sales n join public.sales made using (place_id, sale_key)
                where n.place_id = s.place_id)
where s.number > 1000000;

insert into public.sale_lines (sale_id, medicine_id, sold_as, count, units, price, amount)
select made.id, l.medicine_id, l.sold_as, l.count, l.units, l.price, l.amount
from sample_lines l join public.sales made using (place_id, sale_key)
order by made.id;

alter table public.sales enable trigger sales_activity;

select count(*) as sample_sales, count(distinct place_id) as places from sample_sales;
