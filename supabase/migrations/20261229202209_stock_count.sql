-- =============================================================================
-- 20261229202209_stock_count.sql
--
-- What this is: counting the shelf, correcting a wrong number, and taking
-- expired stock off. Each one is a line that says what the number was, what
-- it is now, why, who and when.
--
-- Why: Anthony, 2026-12-29 (request 374): stock is counted against the
-- system, and "if the medicine that is available is less than what the
-- system says... the people that are selling, they are the ones that will pay
-- for it." So a number never changes without a line that says who changed it.
--
-- Rules:
--   - Only the admin, the pharmacist and the store keeper. Sales never.
--   - The person says the number they saw. If it has moved since (a sale,
--     another person), the save is refused and they look again.
--   - Fewer: it comes off the oldest delivery with that date. More: it is a
--     new line marked "count", so deliveries stay as they came in.
--   - "Expired" is only for a date that has passed, and leaves 0.
--   - One save goes in whole or not at all.
--   - The same save twice within 30 seconds is refused (a double tap).
--
-- Never: delete a stock line, or change or delete a line of the record.
-- =============================================================================


-- ===== 1. Where a stock line came from: a delivery, or a count =====

alter table public.stock_batches
  add column source text not null default 'delivery' check (source in ('delivery', 'count'));


-- ===== 2. The record of every change =====

create table public.stock_changes (
  id           bigint generated always as identity primary key,
  place_id     bigint not null references public.places (id),
  medicine_id  bigint not null references public.medicines (id),
  expires_on   date,
  -- In the smallest unit. The same number twice: counted, and it was right.
  was          integer not null check (was >= 0),
  now_is       integer not null check (now_is between 0 and 1000000),
  reason       text not null check (length(trim(reason)) between 2 and 80),
  changed_by   uuid not null references public.staff (id),
  created_at   timestamptz not null default now()
);

create index stock_changes_by_medicine on public.stock_changes (medicine_id, created_at desc);
create index stock_changes_by_place on public.stock_changes (place_id, created_at desc);
create index stock_changes_by_person on public.stock_changes (changed_by);

-- Supabase gives every new table full rights. Take them all away first,
-- then give back only reading: every write goes through set_stock.
revoke all on public.stock_changes from public, anon, authenticated;
alter table public.stock_changes enable row level security;
grant select on public.stock_changes to authenticated;

create policy stock_changes_read on public.stock_changes
  for select to authenticated
  using (
    place_id = (select private.my_place())
    and (select private.has_role(array['admin', 'pharmacist', 'store_keeper']::public.staff_role[]))
  );

create trigger stock_changes_activity after insert on public.stock_changes
  for each row execute function private.write_activity();


-- ===== 3. Setting the numbers to what is on the shelf =====
-- lines: [{"expires_on": "2028-06-30", "was": 200, "now_is": 180}, ...]

create function private.set_stock(med_id bigint, lines jsonb, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  me       uuid := (select auth.uid());
  -- Today in Nigeria, whatever time zone the server keeps.
  today    date := (now() at time zone 'Africa/Lagos')::date;
  medicine public.medicines;
  line     record;
  batch    record;
  held     bigint;
  less     bigint;
begin
  if place is null or not private.place_has('medicines')
     or not private.has_role(array['admin', 'pharmacist', 'store_keeper']::public.staff_role[]) then
    raise exception 'Only the admin, the pharmacist or the store keeper can change the store'
      using errcode = '42501';
  end if;
  select * into medicine from public.medicines m where m.id = med_id and m.place_id = place;
  if medicine.id is null then
    raise exception 'That medicine is not on your list' using errcode = 'P0002';
  end if;
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 50 then
    raise exception 'Enter a number' using errcode = '22023';
  end if;
  if length(trim(coalesce(why, ''))) not between 2 and 80 then
    raise exception 'Say why' using errcode = '22023';
  end if;

  -- The same lock as stock_in: one change at a time for this medicine.
  perform pg_advisory_xact_lock(hashtext('stock:' || place || ':' || med_id));

  for line in
    select one.expires_on, count(*) as times, min(one.was) as was, min(one.now_is) as now_is
    from jsonb_to_recordset(lines) as one (expires_on date, was integer, now_is integer)
    group by one.expires_on
  loop
    if line.times > 1 or line.was is null or line.now_is is null
       or line.now_is not between 0 and 1000000 then
      raise exception 'A number is not right' using errcode = '22023';
    end if;
    if trim(why) = 'Expired'
       and (line.now_is <> 0 or line.expires_on is null or line.expires_on >= today) then
      raise exception 'That one has not expired' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.stock_changes c
      where c.medicine_id = med_id and c.changed_by = me and c.was = line.was
        and c.now_is = line.now_is and c.expires_on is not distinct from line.expires_on
        and c.created_at > now() - interval '30 seconds'
    ) then
      raise exception 'Already saved a moment ago' using errcode = '23505';
    end if;

    select coalesce(sum(b.remaining), 0) into held from public.stock_batches b
    where b.place_id = place and b.medicine_id = med_id
      and b.expires_on is not distinct from line.expires_on;
    if held <> line.was then
      raise exception 'The number has changed since you opened it' using errcode = '22023';
    end if;

    if line.now_is > held then
      if held = 0 then
        -- A date the store did not have: the same rules as a delivery.
        if line.expires_on is null and medicine.kind <> 'supply' then
          raise exception 'A medicine needs its expiry date' using errcode = '22023';
        end if;
        if line.expires_on < today then
          raise exception 'It has already expired' using errcode = '22023';
        end if;
        if line.expires_on > today + 5500 then
          raise exception 'That expiry date is too far away' using errcode = '22023';
        end if;
      end if;
      insert into public.stock_batches
        (place_id, medicine_id, expires_on, received, remaining, added_by, source)
      values (place, med_id, line.expires_on, line.now_is - held, line.now_is - held, me, 'count');
    end if;

    less := held - line.now_is;
    for batch in
      select b.id, b.remaining from public.stock_batches b
      where less > 0 and b.place_id = place and b.medicine_id = med_id and b.remaining > 0
        and b.expires_on is not distinct from line.expires_on
      order by b.id
    loop
      exit when less <= 0;
      update public.stock_batches b
      set remaining = b.remaining - least(b.remaining, less)
      where b.id = batch.id;
      less := less - least(batch.remaining, less);
    end loop;

    insert into public.stock_changes
      (place_id, medicine_id, expires_on, was, now_is, reason, changed_by)
    values (place, med_id, line.expires_on, line.was, line.now_is, trim(why), me);
  end loop;
end;
$$;


-- ===== 4. The public door, and who may use it =====

create function public.set_stock(med_id bigint, lines jsonb, why text)
returns void language sql security invoker set search_path = ''
as $$ select private.set_stock(med_id, lines, why); $$;

revoke execute on function private.set_stock(bigint, jsonb, text) from public, anon;
revoke execute on function public.set_stock(bigint, jsonb, text) from public, anon;
grant execute on function private.set_stock(bigint, jsonb, text) to authenticated;
grant execute on function public.set_stock(bigint, jsonb, text) to authenticated;
