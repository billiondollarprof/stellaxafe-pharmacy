-- =============================================================================
-- 20261230190000_offline_sales.sql: sales made with no internet, sent later.
--
-- Why: request 389 (Anthony, 2026-12-30): "They will still take their payment,
-- and the system will keep the log. And when internet comes, the system then
-- uploads the log." The money is already paid, so a late sale is written down
-- as it happened: at its own time, at the price the customer paid.
--
-- Two computers with no internet may both sell the last pack: "it should show
-- that this thing is short, and they should check for it." Both sales stay. What
-- the store did not have goes in stock_short until somebody has checked.
--
-- It is still checked. A late sale is refused when the price was never on the
-- list, when it had expired on that day, or when the person does not sell. The
-- device keeps a refused one and says so.
--
-- Never: take the missing ones off another expiry date. That would make two
-- dates wrong.
--
-- Undo: supabase/rollbacks/20261230190000_offline_sales.down.sql
-- =============================================================================


-- ===== 1. When a late sale reached the database. Empty: sold with internet =====

alter table public.sales add column arrived_at timestamptz;


-- ===== 2. What is short =====

create table public.stock_short (
  id           bigint generated always as identity primary key,
  place_id     bigint not null references public.places (id),
  sale_id      bigint not null references public.sales (id),
  medicine_id  bigint not null references public.medicines (id),
  expires_on   date,
  -- In the smallest unit.
  units        integer not null check (units > 0),
  created_at   timestamptz not null default now(),
  checked_by   uuid references public.staff (id),
  checked_at   timestamptz,
  check ((checked_by is null) = (checked_at is null))
);
create index stock_short_open on public.stock_short (place_id) where checked_at is null;
create index stock_short_by_sale on public.stock_short (sale_id);
create index stock_short_by_medicine on public.stock_short (medicine_id);
create index stock_short_by_person on public.stock_short (checked_by);

revoke all on public.stock_short from public, anon, authenticated;
alter table public.stock_short enable row level security;
grant select on public.stock_short to authenticated;
-- Whoever can count the store and put it right.
create policy stock_short_read on public.stock_short for select to authenticated
  using (place_id = (select private.my_place()) and (select private.can_restock()));
create trigger stock_short_activity after insert or update on public.stock_short
  for each row execute function private.write_activity();
grant execute on function private.can_restock() to authenticated;


-- ===== 3. Writing down a late sale =====
-- Answers {number, short}. The same sale again gives the same answer.

create function private.send_late_sale(sale_key uuid, paid_by text, lines jsonb, sold_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  me       uuid := (select auth.uid());
  -- A clock that is wrong never puts a sale in the future, or years ago.
  at_time  timestamptz := greatest(least(sold_at, now()), now() - interval '60 days');
  that_day date := (at_time at time zone 'Africa/Lagos')::date;
  done     public.sales;
  medicine public.medicines;
  line     record;
  part     record;
  batch    record;
  all_units bigint;
  needed   bigint;
  new_line bigint;
  sum_all  numeric := 0;
begin
  if place is null or not private.place_has('medicines') or not private.can_sell() then
    raise exception 'Only the store owner, the pharmacist or sales can sell' using errcode = '42501';
  end if;
  if send_late_sale.sale_key is null or at_time is null or send_late_sale.paid_by is null
     or send_late_sale.paid_by not in ('cash', 'transfer', 'pos')
     or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then
    raise exception 'The sale is not complete' using errcode = '22023';
  end if;

  -- The same locks as make_sale, in the same order.
  perform pg_advisory_xact_lock(hashtext('sale-key:' || send_late_sale.sale_key));
  select * into done from public.sales s
  where s.place_id = place and s.sale_key = send_late_sale.sale_key;
  if done.id is not null then
    if done.sold_by <> me then
      raise exception 'That sale belongs to somebody else' using errcode = '42501';
    end if;
    return jsonb_build_object('number', done.number, 'short',
      exists (select 1 from public.stock_short x where x.sale_id = done.id));
  end if;
  for line in
    select distinct one.medicine_id
    from jsonb_to_recordset(lines) as one (medicine_id bigint) order by one.medicine_id
  loop
    perform pg_advisory_xact_lock(hashtext('stock:' || place || ':' || line.medicine_id));
  end loop;
  perform pg_advisory_xact_lock(hashtext('sale-number:' || place));

  insert into public.sales (place_id, number, sale_key, sold_by, paid_by, total, created_at, arrived_at)
  values (
    place, (select coalesce(max(s.number), 0) + 1 from public.sales s where s.place_id = place),
    send_late_sale.sale_key, me, send_late_sale.paid_by, 1, at_time, now()
  )
  returning * into done;

  for line in
    select * from jsonb_to_recordset(lines)
      as one (medicine_id bigint, sold_as text, count integer, price numeric, take jsonb)
  loop
    -- Taken off the list since: it was sold all the same.
    select * into medicine from public.medicines m where m.id = line.medicine_id and m.place_id = place;
    if medicine.id is null then
      raise exception 'That medicine is not on your list' using errcode = 'P0002';
    end if;
    if line.count is null or line.count not between 1 and 100000
       or line.sold_as is null or line.sold_as not in ('unit', 'card', 'pack')
       or jsonb_typeof(line.take) is distinct from 'array' then
      raise exception 'The number to sell is not right' using errcode = '22023';
    end if;
    -- The price now, or one it had before.
    if line.price is null or not (
      line.price is not distinct from case line.sold_as
        when 'unit' then medicine.price_unit when 'card' then medicine.price_card
        else medicine.price_pack end
      or exists (
        select 1 from public.price_changes c
        where c.medicine_id = medicine.id and c.sold_as = line.sold_as
          and line.price in (c.was, c.now_is)
      )
    ) then
      raise exception 'The price of % was never on the list', medicine.name using errcode = '22023';
    end if;
    select sum(t.units) into all_units from jsonb_to_recordset(line.take) as t (units integer);
    -- A pack size changed since is accepted, but every pack is the same size.
    if all_units is null or all_units not between line.count and 1000000
       or all_units % line.count <> 0 or (line.sold_as = 'unit' and all_units <> line.count) then
      raise exception 'The number to sell is not right' using errcode = '22023';
    end if;

    insert into public.sale_lines (sale_id, medicine_id, sold_as, count, units, price, amount)
    values (done.id, medicine.id, line.sold_as, line.count, all_units, line.price, line.price * line.count)
    returning id into new_line;
    sum_all := sum_all + line.price * line.count;

    for part in
      select t.expires_on, t.units from jsonb_to_recordset(line.take) as t (expires_on date, units integer)
    loop
      if part.units is null or part.units < 1 then
        raise exception 'The number to sell is not right' using errcode = '22023';
      end if;
      if part.expires_on < that_day then
        raise exception '% had expired', medicine.name using errcode = '22023';
      end if;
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
        insert into public.stock_short (place_id, sale_id, medicine_id, expires_on, units)
        values (place, done.id, medicine.id, part.expires_on, needed);
      end if;
    end loop;
  end loop;

  update public.sales s set total = sum_all where s.id = done.id;
  return jsonb_build_object('number', done.number, 'short',
    exists (select 1 from public.stock_short x where x.sale_id = done.id));
end;
$$;


-- ===== 4. "I have checked it" =====

create function private.short_checked(med_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_restock() then
    raise exception 'Your role cannot change the stock or a price' using errcode = '42501';
  end if;
  update public.stock_short x set checked_by = (select auth.uid()), checked_at = now()
  where x.place_id = private.my_place() and x.medicine_id = med_id and x.checked_at is null;
end;
$$;


-- ===== 5. The doors for the app =====

create function public.send_late_sale(sale_key uuid, paid_by text, lines jsonb, sold_at timestamptz)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.send_late_sale(sale_key, paid_by, lines, sold_at); $$;
create function public.short_checked(med_id bigint)
returns void language sql security invoker set search_path = ''
as $$ select private.short_checked(med_id); $$;

revoke execute on function
  private.send_late_sale(uuid, text, jsonb, timestamptz), public.send_late_sale(uuid, text, jsonb, timestamptz),
  private.short_checked(bigint), public.short_checked(bigint)
from public, anon;
grant execute on function
  private.send_late_sale(uuid, text, jsonb, timestamptz), public.send_late_sale(uuid, text, jsonb, timestamptz),
  private.short_checked(bigint), public.short_checked(bigint)
to authenticated;
