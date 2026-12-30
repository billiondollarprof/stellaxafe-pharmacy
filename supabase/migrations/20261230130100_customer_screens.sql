-- =============================================================================
-- 20261230130100_customer_screens.sql: the customer's screen.
--
-- Why: request 374 (Anthony, 2026-12-29): a screen for the customer, at its own
-- address, that shows the sale while it is typed and clears after payment. Built
-- with request 388 (2026-12-30: "you can do the customer screen").
--
-- How it is connected: the screen is a tablet or a TV with nobody signed in. It
-- makes a long secret key, keeps it, and shows 6 letters and numbers worked out
-- from it. Somebody who sells types those 6 in the app. From then on the screen
-- asks with its key, and gets that till's sale. The first key that asks is
-- remembered, so another one with the same 6 letters gets nothing.
--
-- Rules:
--   - Only who sells connects a screen, shows a sale on it or disconnects it,
--     and only in their own place.
--   - The screen gets the name of the place, the lines and the total. Never who
--     is selling, the stock, or an earlier sale.
--   - A sale left for 15 minutes is not shown any more.
--
-- Never: give the anon role the table. It has one function, and that one needs
-- the key.
--
-- Undo: supabase/rollbacks/20261230130100_customer_screens.down.sql
-- =============================================================================


-- ===== 1. The screens of each place =====

create table public.screens (
  id          bigint generated always as identity primary key,
  place_id    bigint not null references public.places (id),
  -- "Screen 1", "Screen 2" in each place.
  number      integer not null check (number > 0),
  code        text not null check (code ~ '^[2-9A-HJ-NP-Z]{6}$'),
  -- The fingerprint of the screen's key, from the first time it asks.
  key_print   bytea,
  -- What it shows now. Empty: the welcome.
  showing     jsonb check (length(showing::text) <= 20000),
  shown_at    timestamptz,
  is_on       boolean not null default true,
  added_by    uuid not null references public.staff (id),
  created_at  timestamptz not null default now()
);
create unique index screens_one_code on public.screens (code) where is_on;
create unique index screens_one_number on public.screens (place_id, number) where is_on;
create index screens_by_person on public.screens (added_by);

revoke all on public.screens from public, anon, authenticated;
alter table public.screens enable row level security;
grant select (id, place_id, number, code, is_on, created_at) on public.screens to authenticated;
create policy screens_read on public.screens for select to authenticated
  using (place_id = (select private.my_place()) and (select private.can_sell()));

-- Connected and disconnected go in the activity log. What it shows does not.
create trigger screens_activity after insert or update of is_on on public.screens
  for each row execute function private.write_activity();


-- ===== 2. Connecting one: the 6 letters and numbers on the screen =====

create function private.connect_screen(typed text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  place  bigint := private.my_place();
  clean  text := upper(regexp_replace(coalesce(typed, ''), '[^0-9A-Za-z]', '', 'g'));
  screen public.screens;
begin
  if place is null or not private.can_sell() then
    raise exception 'Only somebody who sells can connect a screen' using errcode = '42501';
  end if;
  if clean !~ '^[2-9A-HJ-NP-Z]{6}$' then
    raise exception 'That is not a screen code' using errcode = '22023';
  end if;
  -- One at a time, so two never get the same number.
  perform pg_advisory_xact_lock(hashtext('screens:' || place));
  select * into screen from public.screens s where s.code = clean and s.is_on;
  if screen.id is not null and screen.place_id <> place then
    raise exception 'That screen is already connected' using errcode = '22023';
  end if;
  if screen.id is null then
    if (select count(*) from public.screens s where s.place_id = place and s.is_on) >= 20 then
      raise exception 'Too many screens' using errcode = '22023';
    end if;
    insert into public.screens (place_id, number, code, added_by)
    values (
      place,
      -- The lowest number that is free.
      (select min(n) from generate_series(1, 20) as n
       where not exists (select 1 from public.screens s where s.place_id = place and s.is_on and s.number = n)),
      clean, (select auth.uid())
    )
    returning * into screen;
  end if;
  return jsonb_build_object('id', screen.id, 'number', screen.number, 'code', screen.code);
end;
$$;


-- ===== 3. Showing the sale on it, and disconnecting it =====
-- Both answer false when that screen is not connected any more.

create function private.show_on_screen(screen_id bigint, sale jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_sell() then
    raise exception 'Only somebody who sells can use a screen' using errcode = '42501';
  end if;
  update public.screens s set showing = sale, shown_at = now()
  where s.id = screen_id and s.place_id = private.my_place() and s.is_on;
  return found;
end;
$$;

create function private.disconnect_screen(screen_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_sell() then
    raise exception 'Only somebody who sells can use a screen' using errcode = '42501';
  end if;
  update public.screens s set is_on = false, showing = null
  where s.id = screen_id and s.place_id = private.my_place() and s.is_on;
  return found;
end;
$$;


-- ===== 4. What the screen itself asks, with its key and nobody signed in =====

-- The 6 letters and numbers of a key. web/lib/screen/key.ts works out the same.
-- No 0, 1, I or O, which look alike.
create function private.screen_code(key_print bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', get_byte(key_print, n) % 32 + 1, 1), '' order by n)
  from generate_series(0, 5) as n;
$$;

-- In a schema of its own, because the private one stays closed to anybody who
-- is not signed in (as the setup codes do, setup_door).
create schema screen_door;
revoke all on schema screen_door from public;
grant usage on schema screen_door to anon, authenticated;

create function screen_door.look_at_screen(screen_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  print  bytea;
  screen public.screens;
begin
  if screen_key is null or screen_key !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  print := sha256(convert_to(screen_key, 'UTF8'));
  select * into screen from public.screens s where s.code = private.screen_code(print) and s.is_on;
  if screen.id is null then
    return null;
  end if;
  if screen.key_print is null then
    -- The first to ask is the one.
    update public.screens s set key_print = print where s.id = screen.id and s.key_print is null;
    if not found then
      return null;
    end if;
  elsif screen.key_print <> print then
    return null;
  end if;
  return jsonb_build_object(
    'number', screen.number,
    'place', (select p.name from public.places p where p.id = screen.place_id and p.is_active),
    'showing', case when screen.shown_at > now() - interval '15 minutes' then screen.showing end
  );
end;
$$;


-- ===== 5. The doors, and who may use each =====

create function public.connect_screen(typed text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.connect_screen(typed); $$;
create function public.show_on_screen(screen_id bigint, sale jsonb)
returns boolean language sql security invoker set search_path = ''
as $$ select private.show_on_screen(screen_id, sale); $$;
create function public.disconnect_screen(screen_id bigint)
returns boolean language sql security invoker set search_path = ''
as $$ select private.disconnect_screen(screen_id); $$;
create function public.look_at_screen(screen_key text)
returns jsonb language sql security invoker set search_path = ''
as $$ select screen_door.look_at_screen(screen_key); $$;

revoke execute on function
  private.connect_screen(text), private.show_on_screen(bigint, jsonb), private.disconnect_screen(bigint),
  screen_door.look_at_screen(text), private.screen_code(bytea),
  public.connect_screen(text), public.show_on_screen(bigint, jsonb), public.disconnect_screen(bigint),
  public.look_at_screen(text)
  from public, anon, authenticated;
-- The rule on the table asks can_sell, so the person asking may run it.
grant execute on function
  private.can_sell(), private.connect_screen(text), private.show_on_screen(bigint, jsonb), private.disconnect_screen(bigint),
  public.connect_screen(text), public.show_on_screen(bigint, jsonb), public.disconnect_screen(bigint)
  to authenticated;
grant execute on function screen_door.look_at_screen(text), public.look_at_screen(text)
  to anon, authenticated;
