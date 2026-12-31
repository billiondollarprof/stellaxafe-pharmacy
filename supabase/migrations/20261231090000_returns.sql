-- =============================================================================
-- 20261231090000_returns.sql: a customer brings a medicine back.
--
-- Why: request 390 (Anthony, 2026-12-29 and 31): "a medicine can be returned
-- and changed for another, from the history", for 24 hours or less, by "either
-- the person who sold it or the owner". With no store owner: the seller or the
-- admin.
--
-- The first sale is never changed. A return is its own record beside it, with
-- its own number. The money is what the customer paid that day.
--
-- Back on the shelf only when the seller says so. It then goes into the store
-- as a new entry under the expiry date it was sold with.
--
-- Never: give back more than was sold, or take a return after the place's time.
--
-- Undo: supabase/rollbacks/20261231090000_returns.down.sql
-- =============================================================================


-- ===== 1. How long each place takes a return. 0: no returns =====

alter table public.places
  add column return_minutes integer not null default 1440
  check (return_minutes in (0, 15, 60, 1440));
grant update (return_minutes) on public.places to authenticated;


-- ===== 2. The tables =====

create table public.returns (
  id           bigint generated always as identity primary key,
  place_id     bigint not null references public.places (id),
  -- The return's own number: 1, 2, 3 in each pharmacy.
  number       bigint not null,
  return_key   uuid not null,
  sale_id      bigint not null references public.sales (id),
  returned_by  uuid not null references public.staff (id),
  -- What the medicines cost the customer.
  total        numeric(12, 2) not null check (total > 0),
  -- Changed for another: the new sale, and how much of it this paid for.
  new_sale_id  bigint unique references public.sales (id),
  used         numeric(12, 2) not null default 0 check (used between 0 and total),
  -- The rest was handed back, and how.
  given_by     text check (given_by in ('cash', 'transfer')),
  created_at   timestamptz not null default now(),
  unique (place_id, number),
  unique (place_id, return_key),
  check ((new_sale_id is null) = (used = 0)),
  check ((given_by is null) = (used = total))
);
create index returns_by_place on public.returns (place_id, created_at desc);
create index returns_by_sale on public.returns (sale_id);
create index returns_by_person on public.returns (returned_by);

create table public.return_lines (
  id           bigint generated always as identity primary key,
  return_id    bigint not null references public.returns (id),
  line_id      bigint not null references public.sale_lines (id),
  -- Counted the way it was sold: 2 cards, 1 pack.
  count        integer not null check (count > 0),
  units        integer not null check (units > 0),
  amount       numeric(12, 2) not null check (amount > 0),
  reason       text not null check (length(trim(reason)) between 2 and 80),
  to_shelf     boolean not null
);
create index return_lines_by_return on public.return_lines (return_id);
create index return_lines_by_line on public.return_lines (line_id);

-- What went back on the shelf, under which date.
create table public.return_parts (
  id              bigint generated always as identity primary key,
  return_line_id  bigint not null references public.return_lines (id),
  batch_id        bigint not null references public.stock_batches (id),
  units           integer not null check (units > 0)
);
create index return_parts_by_line on public.return_parts (return_line_id);
create index return_parts_by_batch on public.return_parts (batch_id);


-- ===== 3. Who may read them. Nobody writes them directly =====

revoke all on public.returns, public.return_lines, public.return_parts from public, anon, authenticated;
alter table public.returns enable row level security;
alter table public.return_lines enable row level security;
alter table public.return_parts enable row level security;
grant select on public.returns, public.return_lines, public.return_parts to authenticated;

-- Whoever may read the sale may read its return: the rule on sales decides.
create policy returns_read on public.returns for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy return_lines_read on public.return_lines for select to authenticated
  using (exists (select 1 from public.returns r where r.id = return_id));
create policy return_parts_read on public.return_parts for select to authenticated
  using (exists (select 1 from public.return_lines l where l.id = return_line_id));

create trigger returns_activity after insert on public.returns
  for each row execute function private.write_activity();


-- ===== 4. A seller may put a returned medicine back, and nothing else =====
-- Adding stock stays with those who restock. An entry marked 'return' is
-- written only by save_return below: nobody can write to this table directly.

alter table public.stock_batches drop constraint stock_batches_source_check;
alter table public.stock_batches add constraint stock_batches_source_check
  check (source in ('delivery', 'count', 'return'));

create function private.only_restockers_or_return()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source <> 'return' and (select auth.uid()) is not null and not private.can_restock() then
    raise exception 'Your role cannot change the stock or a price' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger stock_batches_only_restockers on public.stock_batches;
create trigger stock_batches_only_restockers before insert on public.stock_batches
  for each row execute function private.only_restockers_or_return();


-- ===== 5. Taking a return =====
-- items: [{"line_id": 7, "count": 1, "reason": "Wrong medicine", "to_shelf": true,
--          "take": [{"expires_on": "2028-06-30", "units": 10}]}, ...]
-- "take" is the date on the pack, and is needed only for the shelf.
-- given_by: cash or transfer, for the money handed back.
-- To change it for another, new_sale is {"sale_key", "paid_by", "lines"}, the
-- same as make_sale. Both are saved together, or neither is.
-- Answers {number, total, used, given, sale_number}.

create function private.save_return(
  return_key uuid, sale bigint, items jsonb, given_by text, new_sale jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  place    bigint := private.my_place();
  me       uuid := (select auth.uid());
  -- Today in Nigeria, whatever time zone the server keeps.
  today    date := (now() at time zone 'Africa/Lagos')::date;
  allowed  integer;
  sold     public.sales;
  done     public.returns;
  bought   public.sales;
  item     record;
  part     record;
  line     public.sale_lines;
  new_line bigint;
  batch    bigint;
  size     integer;
  sum_all  numeric := 0;
  covered  numeric := 0;
begin
  if place is null or not private.place_has('medicines') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if save_return.return_key is null or jsonb_typeof(items) is distinct from 'array'
     or jsonb_array_length(items) not between 1 and 100 then
    raise exception 'The return is not complete' using errcode = '22023';
  end if;

  -- The same return again (a double tap, or a poor network): the same answer.
  perform pg_advisory_xact_lock(hashtext('return-key:' || save_return.return_key));
  select * into done from public.returns r
  where r.place_id = place and r.return_key = save_return.return_key;
  if done.id is not null then
    if done.returned_by <> me then
      raise exception 'That return belongs to somebody else' using errcode = '42501';
    end if;
    return jsonb_build_object('number', done.number, 'total', done.total, 'used', done.used,
      'given', done.total - done.used,
      'sale_number', (select s.number from public.sales s where s.id = done.new_sale_id));
  end if;

  -- Who, and in time? One return at a time on this sale.
  select * into sold from public.sales s where s.id = sale and s.place_id = place for update;
  if sold.id is null then
    raise exception 'That sale is not here' using errcode = 'P0002';
  end if;
  if not (sold.sold_by = me or private.my_role() = 'owner'
          or (private.is_admin() and not private.has_owner(place))) then
    raise exception 'Only the person who sold it or the store owner can take it back'
      using errcode = '42501';
  end if;
  select p.return_minutes into allowed from public.places p where p.id = place;
  if allowed = 0 then
    raise exception 'This pharmacy does not take returns' using errcode = '22023';
  end if;
  if now() > sold.created_at + make_interval(mins => allowed) then
    raise exception 'The time to return it has passed' using errcode = '22023';
  end if;

  -- The same locks as make_sale, in the same order, for both halves at once.
  for item in
    select l.medicine_id
    from jsonb_to_recordset(items) as one (line_id bigint)
    join public.sale_lines l on l.id = one.line_id and l.sale_id = sold.id
    union
    select one.medicine_id
    from jsonb_to_recordset(case when jsonb_typeof(new_sale -> 'lines') = 'array'
                                 then new_sale -> 'lines' else '[]' end) as one (medicine_id bigint)
    where one.medicine_id is not null
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtext('stock:' || place || ':' || item.medicine_id));
  end loop;

  -- What it comes to, first, because the return is written with its total.
  select sum(l.price * one.count) into sum_all
  from jsonb_to_recordset(items) as one (line_id bigint, count integer)
  join public.sale_lines l on l.id = one.line_id and l.sale_id = sold.id
  where one.count > 0;
  if sum_all is null then
    raise exception 'The return is not complete' using errcode = '22023';
  end if;

  -- The rows of the store are written before the new sale, so a pack that comes
  -- back can be sold again in the same visit. The return itself needs the new
  -- sale's id, so it starts as "all handed back" and is put right in section 6.
  perform pg_advisory_xact_lock(hashtext('return-number:' || place));
  insert into public.returns (place_id, number, return_key, sale_id, returned_by, total, given_by)
  values (
    place, (select coalesce(max(r.number), 0) + 1 from public.returns r where r.place_id = place),
    save_return.return_key, sold.id, me, sum_all, coalesce(save_return.given_by, 'cash')
  )
  returning * into done;

  for item in
    select * from jsonb_to_recordset(items)
      as one (line_id bigint, count integer, reason text, to_shelf boolean, take jsonb)
  loop
    select * into line from public.sale_lines l where l.id = item.line_id and l.sale_id = sold.id;
    if line.id is null then
      raise exception 'That medicine is not in this sale' using errcode = 'P0002';
    end if;
    if item.count is null or item.count < 1
       or item.count + (select coalesce(sum(r.count), 0) from public.return_lines r where r.line_id = line.id)
          > line.count then
      raise exception 'That is more than was sold' using errcode = '22023';
    end if;
    if length(trim(coalesce(item.reason, ''))) not between 2 and 80 or item.to_shelf is null then
      raise exception 'Say why, and where it goes' using errcode = '22023';
    end if;
    size := line.units / line.count;

    insert into public.return_lines (return_id, line_id, count, units, amount, reason, to_shelf)
    values (done.id, line.id, item.count, item.count * size, line.price * item.count,
            trim(item.reason), item.to_shelf)
    returning id into new_line;
    continue when not item.to_shelf;

    if jsonb_typeof(item.take) is distinct from 'array'
       or (select sum(t.units) from jsonb_to_recordset(item.take) as t (units integer))
          is distinct from item.count::bigint * size then
      raise exception 'Choose the expiry date again' using errcode = '22023';
    end if;
    for part in
      select t.expires_on, t.units from jsonb_to_recordset(item.take) as t (expires_on date, units integer)
    loop
      if part.units is null or part.units < 1 then
        raise exception 'The number is not right' using errcode = '22023';
      end if;
      if part.expires_on < today then
        raise exception 'It has expired, so it cannot go back on the shelf' using errcode = '22023';
      end if;
      -- Never more under a date than this sale took from it. What was sold
      -- with no internet, and the store did not have, counts as well.
      if part.units + (
        select coalesce(sum(p.units), 0) from public.return_parts p
        join public.stock_batches b on b.id = p.batch_id
        join public.return_lines rl on rl.id = p.return_line_id
        join public.sale_lines l on l.id = rl.line_id
        where l.sale_id = sold.id and l.medicine_id = line.medicine_id
          and b.expires_on is not distinct from part.expires_on
      ) > (
        select coalesce(sum(p.units), 0) from public.sale_parts p
        join public.stock_batches b on b.id = p.batch_id
        join public.sale_lines l on l.id = p.line_id
        where l.sale_id = sold.id and l.medicine_id = line.medicine_id
          and b.expires_on is not distinct from part.expires_on
      ) + (
        select coalesce(sum(x.units), 0) from public.stock_short x
        where x.sale_id = sold.id and x.medicine_id = line.medicine_id
          and x.expires_on is not distinct from part.expires_on
      ) then
        raise exception 'It was not sold with that date' using errcode = '22023';
      end if;
      insert into public.stock_batches
        (place_id, medicine_id, expires_on, received, remaining, added_by, source)
      values (place, line.medicine_id, part.expires_on, part.units, part.units, me, 'return')
      returning id into batch;
      insert into public.return_parts (return_line_id, batch_id, units)
      values (new_line, batch, part.units);
    end loop;
  end loop;

  -- ===== 6. Changed for another: the new sale, and what is left to hand back =====
  if new_sale is not null then
    if exists (select 1 from public.sales s
               where s.place_id = place and s.sale_key = (new_sale ->> 'sale_key')::uuid) then
      raise exception 'That sale is already saved' using errcode = '23505';
    end if;
    perform private.make_sale((new_sale ->> 'sale_key')::uuid, new_sale ->> 'paid_by', new_sale -> 'lines');
    select * into bought from public.sales s
    where s.place_id = place and s.sale_key = (new_sale ->> 'sale_key')::uuid;
    covered := least(bought.total, sum_all);
  end if;
  if covered < sum_all and (save_return.given_by is null
                            or save_return.given_by not in ('cash', 'transfer')) then
    raise exception 'Say how the money goes back' using errcode = '22023';
  end if;
  update public.returns r
  set new_sale_id = bought.id, used = covered,
      given_by = case when covered < sum_all then save_return.given_by end
  where r.id = done.id;

  return jsonb_build_object('number', done.number, 'total', sum_all, 'used', covered,
    'given', sum_all - covered, 'sale_number', bought.number);
end;
$$;


-- ===== 7. The reasons typed with Other, offered to everybody here =====

create function private.return_reasons()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select l.reason from public.return_lines l
  join public.returns r on r.id = l.return_id
  where r.place_id = private.my_place()
  group by l.reason order by count(*) desc, l.reason limit 30;
$$;


-- ===== 8. The charts: what came back comes off the day it was sold =====

create or replace function private.sales_insight(period text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  place     bigint := private.my_place();
  me        uuid := (select auth.uid());
  everybody boolean := private.can_manage_medicines();
  today     date := (now() at time zone 'Africa/Lagos')::date;
  step      text;
  first_day date;
  steps     jsonb;
  best      jsonb;
begin
  if place is null or not private.place_has('medicines') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  case period
    when 'week' then step := 'day'; first_day := today - 6;
    when 'month' then step := 'day'; first_day := today - 29;
    when 'year' then step := 'month'; first_day := date_trunc('month', today) - interval '11 months';
    when 'five_years' then step := 'year'; first_day := date_trunc('year', today) - interval '4 years';
    else raise exception 'No such period' using errcode = '22023';
  end case;

  -- A day with no sale is there too, with 0.
  select jsonb_agg(jsonb_build_object('day', d.day, 'sales', d.sales, 'total', d.total) order by d.day)
  into steps
  from (
    select g.at::date as day, count(s.id) as sales, coalesce(sum(s.total - coalesce(b.total, 0)), 0) as total
    from generate_series(first_day::timestamp, today::timestamp, ('1 ' || step)::interval) as g (at)
    left join public.sales s
      on s.place_id = place and (everybody or s.sold_by = me)
      and s.created_at >= (first_day::timestamp at time zone 'Africa/Lagos')
      and date_trunc(step, s.created_at at time zone 'Africa/Lagos') = g.at
    left join (
      select r.sale_id, sum(r.total) as total from public.returns r where r.place_id = place group by r.sale_id
    ) as b on b.sale_id = s.id
    group by g.at
  ) as d;

  select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'strength', b.strength, 'total', b.total)
                            order by b.total desc, b.name), '[]')
  into best
  from (
    select m.name, m.strength, sum(l.amount - coalesce(rl.amount, 0)) as total
    from public.sales s
    join public.sale_lines l on l.sale_id = s.id
    join public.medicines m on m.id = l.medicine_id
    left join (
      select x.line_id, sum(x.amount) as amount from public.return_lines x
      join public.returns r on r.id = x.return_id where r.place_id = place group by x.line_id
    ) as rl on rl.line_id = l.id
    where s.place_id = place and (everybody or s.sold_by = me)
      and s.created_at >= (first_day::timestamp at time zone 'Africa/Lagos')
    group by m.id, m.name, m.strength
    having sum(l.amount - coalesce(rl.amount, 0)) > 0
    order by sum(l.amount - coalesce(rl.amount, 0)) desc, m.name limit 5
  ) as b;

  return jsonb_build_object('steps', steps, 'best', best);
end;
$$;


-- ===== 9. The doors for the app, and who may use them =====

create function public.save_return(
  return_key uuid, sale bigint, items jsonb, given_by text, new_sale jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.save_return(return_key, sale, items, given_by, new_sale); $$;
create function public.return_reasons()
returns setof text language sql stable security invoker set search_path = ''
as $$ select private.return_reasons(); $$;

revoke execute on function
  private.only_restockers_or_return(),
  private.save_return(uuid, bigint, jsonb, text, jsonb), public.save_return(uuid, bigint, jsonb, text, jsonb),
  private.return_reasons(), public.return_reasons()
from public, anon, authenticated;
grant execute on function
  private.save_return(uuid, bigint, jsonb, text, jsonb), public.save_return(uuid, bigint, jsonb, text, jsonb),
  private.return_reasons(), public.return_reasons()
to authenticated;
