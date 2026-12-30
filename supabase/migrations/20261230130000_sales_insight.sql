-- =============================================================================
-- 20261230130000_sales_insight.sql: the numbers behind the charts on Home.
--
-- Why: request 388 (Anthony, 2026-12-30): "do the charts, the insight charts."
-- The database adds up the sales, so a phone never downloads a year of them.
--
-- The rule is the same as Sales history: a seller counts their own sales, and
-- who has admin access, the store owner and the pharmacist count everybody's.
--
-- Never: answer with a person's name.
--
-- Undo: supabase/rollbacks/20261230130000_sales_insight.down.sql
-- =============================================================================


-- ===== 1. The sales of a period, and what sold most =====
-- period: week and month are day by day, year month by month, five_years year
-- by year. Answers {"steps": [{"day", "sales", "total"}, ...oldest first],
-- "best": [{"name", "strength", "total"}, ...at most 5]}.

create function private.sales_insight(period text)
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

create function public.sales_insight(period text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.sales_insight(period); $$;


-- ===== 2. Who may use it: signed in staff =====

revoke execute on function private.sales_insight(text), public.sales_insight(text)
  from public, anon, authenticated;
grant execute on function private.sales_insight(text), public.sales_insight(text) to authenticated;
