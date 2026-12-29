-- =============================================================================
-- 20261229170251_stock_in.sql
--
-- What this is: what is in the store. One line is one medicine, with one
-- expiry date, from one delivery: how many came in, and how many are left.
--
-- Why: Anthony, 2026-12-29 (request 374): "Once they enter expiry dates of
-- the medicine to the system, it tells the system that they have that
-- medicine... the moment they finish the last one, it's no longer in the
-- list of what is in the store." And: "you have to enter those expiry dates
-- separately, and the system will have to show it."
--
-- Rules:
--   - Every number is in the smallest unit (tablets, bottles), never packs.
--   - Two expiry dates are two lines. One save with several dates goes in
--     whole or not at all.
--   - Only the admin, the pharmacist and the store keeper put stock in.
--     Everybody in that pharmacy sees it, and nobody outside does.
--   - A medicine always has an expiry date. A supply may have none.
--   - Something already expired is refused.
--   - The same save twice within 30 seconds is refused (a double tap).
--   - A line is never deleted: at 0 left it is no longer shown as in store.
--
-- Never: let the app write a line itself. Every line goes through stock_in.
-- =============================================================================


-- ===== 1. The table =====

create table public.stock_batches (
  id           bigint generated always as identity primary key,
  place_id     bigint not null references public.places (id),
  medicine_id  bigint not null references public.medicines (id),
  -- The last day it is good. "June 2028" on a pack is kept as 30 June 2028.
  -- Empty: a supply with no date on it.
  expires_on   date,
  received     integer not null check (received between 1 and 1000000),
  remaining    integer not null,
  added_by     uuid references public.staff (id),
  -- The entry date, which nobody types.
  created_at   timestamptz not null default now(),
  check (remaining between 0 and received)
);

create index stock_batches_in_store on public.stock_batches (place_id, medicine_id, expires_on)
  where remaining > 0;
create index stock_batches_by_medicine on public.stock_batches (medicine_id);
create index stock_batches_added_by on public.stock_batches (added_by);

-- Supabase gives every new table full rights. Take them all away first,
-- then give back only reading: every write goes through stock_in.
revoke all on public.stock_batches from public, anon, authenticated;
alter table public.stock_batches enable row level security;
grant select on public.stock_batches to authenticated;

create policy stock_batches_read on public.stock_batches
  for select to authenticated
  using (place_id = (select private.my_place()) and (select private.place_has('medicines')));

create trigger stock_batches_activity after insert or update on public.stock_batches
  for each row execute function private.write_activity();
create trigger stock_batches_needs_part before insert or update of place_id on public.stock_batches
  for each row execute function private.needs_medicines();


-- ===== 2. How many days before the expiry date the app says so =====
-- 90 days until the place's admin picks another. The rule that only the
-- admin changes a place is already there (places_admin_update).

alter table public.places
  add column expiry_alert_days integer not null default 90
  check (expiry_alert_days in (30, 60, 90, 120, 180));
grant update (expiry_alert_days) on public.places to authenticated;


-- ===== 3. Putting stock in =====
-- lines: [{"expires_on": "2028-06-30", "count": 200}, ...]. The same date
-- twice in one save is added together.

create function private.stock_in(med_id bigint, lines jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  -- Today in Nigeria, whatever time zone the server keeps.
  today    date := (now() at time zone 'Africa/Lagos')::date;
  medicine public.medicines;
  line     record;
begin
  if place is null or not private.place_has('medicines')
     or not private.has_role(array['admin', 'pharmacist', 'store_keeper']::public.staff_role[]) then
    raise exception 'Only the admin, the pharmacist or the store keeper can put stock in'
      using errcode = '42501';
  end if;
  select * into medicine from public.medicines m where m.id = med_id and m.place_id = place;
  if medicine.id is null then
    raise exception 'That medicine is not on your list' using errcode = 'P0002';
  end if;
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 20 then
    raise exception 'Enter an expiry date and a number' using errcode = '22023';
  end if;

  -- One save at a time for this medicine, so two taps cannot both pass.
  perform pg_advisory_xact_lock(hashtext('stock:' || place || ':' || med_id));

  for line in
    select one.expires_on, sum(one.count) as count, min(one.count) as least
    from jsonb_to_recordset(lines) as one (expires_on date, count integer)
    group by one.expires_on
  loop
    if line.least is null or line.least < 1 or line.count > 1000000 then
      raise exception 'The number that came in is not right' using errcode = '22023';
    end if;
    if line.expires_on is null and medicine.kind <> 'supply' then
      raise exception 'A medicine needs its expiry date' using errcode = '22023';
    end if;
    if line.expires_on < today then
      raise exception 'It has already expired' using errcode = '22023';
    end if;
    if line.expires_on > today + 5500 then
      raise exception 'That expiry date is too far away' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.stock_batches b
      where b.place_id = place and b.medicine_id = med_id and b.added_by = (select auth.uid())
        and b.expires_on is not distinct from line.expires_on and b.received = line.count
        and b.created_at > now() - interval '30 seconds'
    ) then
      raise exception 'Already saved a moment ago' using errcode = '23505';
    end if;
    insert into public.stock_batches (place_id, medicine_id, expires_on, received, remaining, added_by)
    values (place, med_id, line.expires_on, line.count, line.count, (select auth.uid()));
  end loop;
end;
$$;


-- ===== 4. The public door, and who may use it =====

create function public.stock_in(med_id bigint, lines jsonb)
returns void language sql security invoker set search_path = ''
as $$ select private.stock_in(med_id, lines); $$;

revoke execute on function private.stock_in(bigint, jsonb) from public, anon;
revoke execute on function public.stock_in(bigint, jsonb) from public, anon;
grant execute on function private.stock_in(bigint, jsonb) to authenticated;
grant execute on function public.stock_in(bigint, jsonb) to authenticated;
