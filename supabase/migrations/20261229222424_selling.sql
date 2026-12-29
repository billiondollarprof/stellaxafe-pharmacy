-- =============================================================================
-- 20261229222424_selling.sql
--
-- What this is: the price of each medicine, and selling. One sale is one
-- customer: what they took, from which expiry date, how much, how they paid.
-- It also lets a barcode saved on the wrong medicine be taken off.
--
-- Why: Anthony, 2026-12-29 (requests 374 and 384): the stock comes off by
-- itself and the sale stays in the history. "You will show it and show the
-- nearest expiry, but they can decide to choose a different one."
--
-- Rules:
--   - A price is for one pack, one card or one single (a tablet, a bottle).
--     Whoever receives stock fills an empty price. Only the admin and the
--     pharmacist change one, and the record says what it was, who and when.
--   - The admin, the pharmacist and sales may sell. The store keeper may not.
--   - The seller says which expiry date it comes from. Any date that has not
--     passed is allowed. An expired one is refused.
--   - The prices come from the list, never from the seller. If the list has
--     changed since the seller looked, the sale is refused and they look again.
--   - One sale goes in whole or not at all.
--   - Each sale has its own key, made on the device. The same key again gives
--     the same receipt number and sells nothing, however late it comes.
--   - A seller reads their own sales. The admin and the pharmacist read all.
--
-- Never: change or delete a sale. A return will be its own line.
-- =============================================================================


-- ===== 1. The three prices, in naira =====

alter table public.medicines
  add column price_unit numeric(12, 2) check (price_unit > 0),
  add column price_card numeric(12, 2) check (price_card > 0),
  add column price_pack numeric(12, 2) check (price_pack > 0);


-- ===== 2. The record of every price =====

create table public.price_changes (
  id           bigint generated always as identity primary key,
  place_id     bigint not null references public.places (id),
  medicine_id  bigint not null references public.medicines (id),
  sold_as      text not null check (sold_as in ('unit', 'card', 'pack')),
  -- Empty: there was none before, or it was taken away.
  was          numeric(12, 2),
  now_is       numeric(12, 2),
  changed_by   uuid not null references public.staff (id),
  created_at   timestamptz not null default now()
);
create index price_changes_by_medicine on public.price_changes (medicine_id, created_at desc);
create index price_changes_by_place on public.price_changes (place_id);
create index price_changes_by_person on public.price_changes (changed_by);


-- ===== 3. Sales, what was in each, and where it came from =====

create table public.sales (
  id           bigint generated always as identity primary key,
  place_id     bigint not null references public.places (id),
  -- The receipt number: 1, 2, 3 in each pharmacy.
  number       bigint not null,
  sale_key     uuid not null,
  sold_by      uuid not null references public.staff (id),
  paid_by      text not null check (paid_by in ('cash', 'transfer', 'pos')),
  total        numeric(12, 2) not null check (total > 0),
  created_at   timestamptz not null default now(),
  unique (place_id, number),
  unique (place_id, sale_key)
);
create index sales_by_place on public.sales (place_id, created_at desc);
create index sales_by_person on public.sales (sold_by, created_at desc);

create table public.sale_lines (
  id           bigint generated always as identity primary key,
  sale_id      bigint not null references public.sales (id),
  medicine_id  bigint not null references public.medicines (id),
  sold_as      text not null check (sold_as in ('unit', 'card', 'pack')),
  count        integer not null check (count between 1 and 100000),
  -- How many tablets that is, and the price on the day.
  units        integer not null check (units > 0),
  price        numeric(12, 2) not null check (price > 0),
  amount       numeric(12, 2) not null check (amount = price * count)
);
create index sale_lines_by_sale on public.sale_lines (sale_id);
create index sale_lines_by_medicine on public.sale_lines (medicine_id);

-- Which delivery it came from, so a return goes back to its own date.
create table public.sale_parts (
  id           bigint generated always as identity primary key,
  line_id      bigint not null references public.sale_lines (id),
  batch_id     bigint not null references public.stock_batches (id),
  units        integer not null check (units > 0)
);
create index sale_parts_by_line on public.sale_parts (line_id);
create index sale_parts_by_batch on public.sale_parts (batch_id);


-- ===== 4. Who may read them. Nobody writes them directly =====
-- Supabase gives every new table full rights. Take them all away first.

revoke all on public.price_changes, public.sales, public.sale_lines, public.sale_parts
  from public, anon, authenticated;
alter table public.price_changes enable row level security;
alter table public.sales enable row level security;
alter table public.sale_lines enable row level security;
alter table public.sale_parts enable row level security;
grant select on public.price_changes, public.sales, public.sale_lines, public.sale_parts
  to authenticated;

create policy price_changes_read on public.price_changes for select to authenticated
  using (place_id = (select private.my_place()) and (select private.can_manage_medicines()));
create policy sales_read on public.sales for select to authenticated
  using (
    place_id = (select private.my_place()) and (select private.place_has('medicines'))
    and (sold_by = (select auth.uid()) or (select private.can_manage_medicines()))
  );
-- A line is read by whoever may read its sale: the rule above decides.
create policy sale_lines_read on public.sale_lines for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_parts_read on public.sale_parts for select to authenticated
  using (exists (select 1 from public.sale_lines l where l.id = line_id));

create trigger price_changes_activity after insert on public.price_changes
  for each row execute function private.write_activity();
create trigger sales_activity after insert on public.sales
  for each row execute function private.write_activity();


-- ===== 5. Setting the prices =====
-- Empty: leave it as it is. 0: take the price away (admin, pharmacist).

create function private.set_prices(med_id bigint, unit_price numeric, card_price numeric, pack_price numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  medicine public.medicines;
  one      record;
begin
  if place is null or not private.place_has('medicines')
     or not private.has_role(array['admin', 'pharmacist', 'store_keeper']::public.staff_role[]) then
    raise exception 'Only the admin, the pharmacist or the store keeper can enter a price'
      using errcode = '42501';
  end if;
  -- One person at a time on this medicine's prices.
  select * into medicine from public.medicines m
  where m.id = med_id and m.place_id = place for update;
  if medicine.id is null then
    raise exception 'That medicine is not on your list' using errcode = 'P0002';
  end if;

  for one in
    select * from (values
      ('unit', medicine.price_unit, unit_price),
      ('card', medicine.price_card, card_price),
      ('pack', medicine.price_pack, pack_price)
    ) as p (sold_as, was, wanted)
    where p.wanted is not null and nullif(p.wanted, 0) is distinct from p.was
  loop
    if one.wanted < 0 or one.wanted > 10000000 or one.wanted <> round(one.wanted, 2) then
      raise exception 'That price is not right' using errcode = '22023';
    end if;
    if one.was is not null and not private.can_manage_medicines() then
      raise exception 'Only the admin or the pharmacist can change a price' using errcode = '42501';
    end if;
    insert into public.price_changes (place_id, medicine_id, sold_as, was, now_is, changed_by)
    values (place, med_id, one.sold_as, one.was, nullif(one.wanted, 0), (select auth.uid()));
  end loop;

  update public.medicines m
  set price_unit = case when unit_price is null then m.price_unit else nullif(unit_price, 0) end,
      price_card = case when card_price is null then m.price_card else nullif(card_price, 0) end,
      price_pack = case when pack_price is null then m.price_pack else nullif(pack_price, 0) end
  where m.id = med_id;
end;
$$;


-- ===== 6. Selling =====
-- lines: [{"medicine_id": 5, "sold_as": "card", "count": 2, "price": 500,
--          "take": [{"expires_on": "2028-06-30", "units": 20}]}, ...]
-- "take" is the expiry date the seller chose, or two when one is not enough.
-- Answers the receipt number.

create function private.make_sale(sale_key uuid, paid_by text, lines jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  me       uuid := (select auth.uid());
  -- Today in Nigeria, whatever time zone the server keeps.
  today    date := (now() at time zone 'Africa/Lagos')::date;
  done     public.sales;
  medicine public.medicines;
  line     record;
  part     record;
  batch    record;
  size     integer;
  cost     numeric;
  needed   bigint;
  new_line bigint;
  sum_all  numeric := 0;
begin
  if place is null or not private.place_has('medicines')
     or not private.has_role(array['admin', 'pharmacist', 'sales']::public.staff_role[]) then
    raise exception 'Only the admin, the pharmacist or sales can sell' using errcode = '42501';
  end if;
  if make_sale.sale_key is null or make_sale.paid_by is null
     or make_sale.paid_by not in ('cash', 'transfer', 'pos')
     or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then
    raise exception 'The sale is not complete' using errcode = '22023';
  end if;

  -- The same sale again (a double tap, or a poor network): the same answer.
  perform pg_advisory_xact_lock(hashtext('sale-key:' || make_sale.sale_key));
  select * into done from public.sales s where s.place_id = place and s.sale_key = make_sale.sale_key;
  if done.id is not null then
    if done.sold_by <> me then
      raise exception 'That sale belongs to somebody else' using errcode = '42501';
    end if;
    return done.number;
  end if;

  -- The same lock as stock_in and set_stock, always in the same order, so two
  -- sellers wait for each other and never block each other for ever.
  for line in
    select distinct one.medicine_id
    from jsonb_to_recordset(lines) as one (medicine_id bigint) order by one.medicine_id
  loop
    perform pg_advisory_xact_lock(hashtext('stock:' || place || ':' || line.medicine_id));
  end loop;
  -- One receipt number at a time.
  perform pg_advisory_xact_lock(hashtext('sale-number:' || place));
  insert into public.sales (place_id, number, sale_key, sold_by, paid_by, total)
  values (
    place, (select coalesce(max(s.number), 0) + 1 from public.sales s where s.place_id = place),
    make_sale.sale_key, me, make_sale.paid_by, 1
  )
  returning * into done;

  for line in
    select * from jsonb_to_recordset(lines)
      as one (medicine_id bigint, sold_as text, count integer, price numeric, take jsonb)
  loop
    select * into medicine from public.medicines m
    where m.id = line.medicine_id and m.place_id = place and m.is_active;
    if medicine.id is null then
      raise exception 'That medicine is not on your list' using errcode = 'P0002';
    end if;
    if line.count is null or line.count not between 1 and 100000 then
      raise exception 'The number to sell is not right' using errcode = '22023';
    end if;
    size := case line.sold_as when 'unit' then 1 when 'card' then medicine.per_card
                              when 'pack' then medicine.per_pack end;
    cost := case line.sold_as when 'unit' then medicine.price_unit when 'card' then medicine.price_card
                               when 'pack' then medicine.price_pack end;
    if size is null or cost is null then
      raise exception '% has no price for that yet', medicine.name using errcode = '22023';
    end if;
    if line.price is distinct from cost then
      raise exception 'The price of % has changed', medicine.name using errcode = '22023';
    end if;
    if jsonb_typeof(line.take) is distinct from 'array'
       or (select sum(t.units) from jsonb_to_recordset(line.take) as t (units integer))
          is distinct from line.count::bigint * size then
      raise exception 'Choose the expiry date again' using errcode = '22023';
    end if;

    insert into public.sale_lines (sale_id, medicine_id, sold_as, count, units, price, amount)
    values (done.id, medicine.id, line.sold_as, line.count, line.count * size, cost, cost * line.count)
    returning id into new_line;
    sum_all := sum_all + cost * line.count;

    for part in
      select t.expires_on, t.units from jsonb_to_recordset(line.take) as t (expires_on date, units integer)
    loop
      if part.units is null or part.units < 1 then
        raise exception 'The number to sell is not right' using errcode = '22023';
      end if;
      if part.expires_on < today then
        raise exception '% has expired', medicine.name using errcode = '22023';
      end if;
      -- Off that date only, the oldest delivery first.
      needed := part.units;
      for batch in
        select b.id, b.remaining from public.stock_batches b
        where b.place_id = place and b.medicine_id = medicine.id and b.remaining > 0
          and b.expires_on is not distinct from part.expires_on
        order by b.id
      loop
        exit when needed <= 0;
        update public.stock_batches b set remaining = b.remaining - least(b.remaining, needed)
        where b.id = batch.id;
        insert into public.sale_parts (line_id, batch_id, units)
        values (new_line, batch.id, least(batch.remaining, needed));
        needed := needed - least(batch.remaining, needed);
      end loop;
      if needed > 0 then
        raise exception 'Not enough % left with that date', medicine.name using errcode = '22023';
      end if;
    end loop;
  end loop;

  update public.sales s set total = sum_all where s.id = done.id;
  return done.number;
end;
$$;


-- ===== 7. Taking a barcode off the wrong medicine =====

create function private.forget_barcode(med_id bigint, barcode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place bigint := private.my_place();
  gone  bigint;
begin
  if place is null or not private.can_manage_medicines() then
    raise exception 'Only the admin or the pharmacist can take a barcode off' using errcode = '42501';
  end if;
  delete from public.medicine_barcodes b
  where b.place_id = place and b.medicine_id = med_id and b.code = trim(barcode)
  returning b.id into gone;
  if gone is null then
    raise exception 'That barcode is not on this medicine' using errcode = 'P0002';
  end if;
  insert into public.activity_log (place_id, actor_id, action, table_name, record_id)
  values (place, (select auth.uid()), 'delete', 'medicine_barcodes', gone::text);
end;
$$;


-- ===== 8. The public doors, and who may use them =====

create function public.set_prices(med_id bigint, unit_price numeric, card_price numeric, pack_price numeric)
returns void language sql security invoker set search_path = ''
as $$ select private.set_prices(med_id, unit_price, card_price, pack_price); $$;
create function public.make_sale(sale_key uuid, paid_by text, lines jsonb)
returns bigint language sql security invoker set search_path = ''
as $$ select private.make_sale(sale_key, paid_by, lines); $$;
create function public.forget_barcode(med_id bigint, barcode text)
returns void language sql security invoker set search_path = ''
as $$ select private.forget_barcode(med_id, barcode); $$;

revoke execute on function
  private.set_prices(bigint, numeric, numeric, numeric), public.set_prices(bigint, numeric, numeric, numeric),
  private.make_sale(uuid, text, jsonb), public.make_sale(uuid, text, jsonb),
  private.forget_barcode(bigint, text), public.forget_barcode(bigint, text)
  from public, anon;
grant execute on function
  private.set_prices(bigint, numeric, numeric, numeric), public.set_prices(bigint, numeric, numeric, numeric),
  private.make_sale(uuid, text, jsonb), public.make_sale(uuid, text, jsonb),
  private.forget_barcode(bigint, text), public.forget_barcode(bigint, text)
  to authenticated;
