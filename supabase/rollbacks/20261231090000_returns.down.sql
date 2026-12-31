-- Undo for 20261231090000_returns.sql.
-- What is lost: the record of every return, and each place's time for returns.
-- What stays: medicines already put back on the shelf stay in the store, marked
-- as a delivery, because the older rule does not know the word 'return'.
drop function public.return_reasons();
drop function private.return_reasons();
drop function public.save_return(uuid, bigint, jsonb, text, jsonb);
drop function private.save_return(uuid, bigint, jsonb, text, jsonb);
drop table public.return_parts;
drop table public.return_lines;
drop table public.returns;
alter table public.places drop column return_minutes;

drop trigger stock_batches_only_restockers on public.stock_batches;
create trigger stock_batches_only_restockers before insert on public.stock_batches
  for each row execute function private.only_restockers();
drop function private.only_restockers_or_return();
update public.stock_batches set source = 'delivery' where source = 'return';
alter table public.stock_batches drop constraint stock_batches_source_check;
alter table public.stock_batches add constraint stock_batches_source_check
  check (source in ('delivery', 'count'));

-- The charts as they were.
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
    select g.at::date as day, count(s.id) as sales, coalesce(sum(s.total), 0) as total
    from generate_series(first_day::timestamp, today::timestamp, ('1 ' || step)::interval) as g (at)
    left join public.sales s
      on s.place_id = place and (everybody or s.sold_by = me)
      and s.created_at >= (first_day::timestamp at time zone 'Africa/Lagos')
      and date_trunc(step, s.created_at at time zone 'Africa/Lagos') = g.at
    group by g.at
  ) as d;

  select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'strength', b.strength, 'total', b.total)
                            order by b.total desc, b.name), '[]')
  into best
  from (
    select m.name, m.strength, sum(l.amount) as total
    from public.sales s
    join public.sale_lines l on l.sale_id = s.id
    join public.medicines m on m.id = l.medicine_id
    where s.place_id = place and (everybody or s.sold_by = me)
      and s.created_at >= (first_day::timestamp at time zone 'Africa/Lagos')
    group by m.id, m.name, m.strength
    order by sum(l.amount) desc, m.name limit 5
  ) as b;

  return jsonb_build_object('steps', steps, 'best', best);
end;
$$;
