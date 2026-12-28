-- =============================================================================
-- 20261208100000_foundation.sql
--
-- What this is: the first database change for StellaXafe Pharmacy. It makes
-- pharmacies, their staff, invitations, the lock screen PIN, who is online,
-- and the activity log, with the rules (RLS) that keep every pharmacy apart.
--
-- Why: many pharmacies share one database (docs/PLAN.md, section 2). Every
-- row carries its pharmacy, and the database itself refuses to show one
-- pharmacy's rows to another pharmacy's staff. The sign in, PIN, invites
-- and presence work the same way as in the Rhema app, which this copies.
--
-- Never:
--   - turn RLS off on any table here;
--   - give "anon" (people not signed in) any access;
--   - let a person see or change another pharmacy's rows;
--   - let anyone edit or delete an activity log line;
--   - put a customer's details into the activity log.
--
-- Undo: supabase/rollbacks/20261208100000_foundation.down.sql
-- =============================================================================


-- ===== 1. The private area for helper functions ==============================
-- Not exposed through Supabase's Data API, so nobody calls these from outside.
-- The public wrappers further down are the only doors in.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;


-- ===== 2. Fixed lists ========================================================

-- admin: everything. pharmacist: stock, orders, sales, the medicine list.
-- sales: sell, and see stock and prices.
-- store_keeper: receive deliveries and stock in, count the shelves, never
-- sell (Anthony, 2026-12-08: "Let there be a store keeper").
create type public.staff_role as enum ('admin', 'pharmacist', 'sales', 'store_keeper');


-- ===== 3. Pharmacies =========================================================
-- One row per pharmacy that uses the app. Made by StellaXafe (the service
-- key, never a signed in person), through private.start_place below.
-- The address and area are here so pharmacies near each other can be found
-- later (request 297).

create table public.places (
  id          bigint generated always as identity primary key,
  name        text not null check (length(trim(name)) between 2 and 120),
  address     text check (address is null or length(address) <= 300),
  area        text check (area is null or length(area) <= 120),
  state       text check (state is null or length(state) <= 60),
  phone       text check (phone is null or phone ~ '^0[0-9]{10}$'),
  whatsapp    text check (whatsapp is null or whatsapp ~ '^0[0-9]{10}$'),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);


-- ===== 4. Staff ==============================================================
-- One row per person who can sign in. The id is their Supabase sign in
-- account, so "who is asking" is always auth.uid(). A person belongs to one
-- pharmacy.

create table public.staff (
  id                   uuid primary key references auth.users (id) on delete restrict,
  place_id          bigint not null references public.places (id),
  full_name            text not null check (length(trim(full_name)) between 2 and 120),
  email                text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role                 public.staff_role not null,
  -- Admin access. A person is their role first (Anthony, 2026-12-22): a
  -- pharmacist can have admin access too, and is still a pharmacist. The
  -- role 'admin' is for somebody with no other role.
  can_admin            boolean not null default false,
  is_active            boolean not null default true,
  revoked_at           timestamptz,
  -- The lock screen PIN, hashed. Never readable through the API.
  pin_hash             text,
  pin_failed_attempts  integer not null default 0,
  terms_agreed_at      timestamptz,
  terms_version        text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index staff_place_idx on public.staff (place_id);

-- Somebody whose role is admin always has admin access. For every other role
-- it is a tick of its own.
create function private.admin_follows_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.can_admin := new.role = 'admin' or coalesce(new.can_admin, false);
  return new;
end;
$$;

revoke execute on function private.admin_follows_role() from public, anon, authenticated;

create trigger staff_admin_follows_role
  before insert or update of role, can_admin on public.staff
  for each row execute function private.admin_follows_role();


-- ===== 5. Who is asking: the helpers =========================================
-- Each answers one question about the signed in person. They run as the
-- database admin (security definer) so they can read staff without tripping
-- its own rules, and each one checks auth.uid() itself.

create function private.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    join public.places p on p.id = s.place_id
    where s.id = (select auth.uid()) and s.is_active and p.is_active
  );
$$;

-- The pharmacy of the signed in person, or null if they are not active
-- staff of an active pharmacy. Every rule below compares rows with this.
create function private.my_place()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select s.place_id from public.staff s
  join public.places p on p.id = s.place_id
  where s.id = (select auth.uid()) and s.is_active and p.is_active;
$$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    join public.places p on p.id = s.place_id
    where s.id = (select auth.uid()) and s.is_active and p.is_active and s.can_admin
  );
$$;

-- Does the signed in person have one of these roles? Asking for 'admin' also
-- lets in anybody with admin access, whatever their role.
create function private.has_role(roles public.staff_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    join public.places p on p.id = s.place_id
    where s.id = (select auth.uid()) and s.is_active and p.is_active
      and (s.role = any (roles) or (s.can_admin and 'admin' = any (roles)))
  );
$$;

revoke execute on function private.is_active_staff()                 from public, anon;
revoke execute on function private.my_place()                     from public, anon;
revoke execute on function private.is_admin()                        from public, anon;
revoke execute on function private.has_role(public.staff_role[])     from public, anon;
grant  execute on function private.is_active_staff()                 to authenticated;
grant  execute on function private.my_place()                     to authenticated;
grant  execute on function private.is_admin()                        to authenticated;
grant  execute on function private.has_role(public.staff_role[])     to authenticated;


-- ===== 6. Keep updated_at current ============================================

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.touch_updated_at() from public, anon, authenticated;

create trigger places_touch before update on public.places
  for each row execute function private.touch_updated_at();
create trigger staff_touch before update on public.staff
  for each row execute function private.touch_updated_at();


-- ===== 7. The activity log ===================================================
-- Written only by the database, through the trigger below. Nobody can add,
-- change or delete a line through the API, the admin included. It records
-- WHICH fields changed, never their values.

create table public.activity_log (
  id                 bigint generated always as identity primary key,
  place_id        bigint references public.places (id),
  happened_at        timestamptz not null default now(),
  -- When the entry was saved on a phone with no network (Rhema request 296).
  saved_on_device_at timestamptz,
  actor_id           uuid references public.staff (id),
  action             text not null,
  table_name         text not null,
  record_id          text not null,
  changed_fields     text[]
);

create index activity_log_place_time_idx on public.activity_log (place_id, happened_at desc);
create index activity_log_actor_idx on public.activity_log (actor_id, happened_at desc);

create function private.write_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed  text[];
  row_data jsonb := to_jsonb(new);
  place    bigint;
begin
  if tg_op = 'UPDATE' then
    select array_agg(key order by key) into changed
    from jsonb_each(row_data) as after_values
    where after_values.value is distinct from (to_jsonb(old) -> after_values.key)
      and after_values.key not in ('updated_at', 'pin_hash', 'pin_failed_attempts');
    -- Nothing a person would care about changed (only the PIN tries).
    if changed is null then
      return new;
    end if;
  end if;

  -- The pharmacy the row belongs to: the pharmacies table is its own.
  place := case
    when tg_table_name = 'places' then (row_data ->> 'id')::bigint
    else (row_data ->> 'place_id')::bigint
  end;

  -- Somebody opening a new place is not staff for the first few lines, so
  -- those lines carry no name; their own staff line follows them.
  insert into public.activity_log (place_id, actor_id, action, table_name, record_id, changed_fields)
  values (place, (select s.id from public.staff s where s.id = (select auth.uid())), lower(tg_op), tg_table_name, row_data ->> 'id', changed);

  return new;
end;
$$;

revoke execute on function private.write_activity() from public, anon, authenticated;

create trigger places_activity after insert or update on public.places
  for each row execute function private.write_activity();
create trigger staff_activity after insert or update on public.staff
  for each row execute function private.write_activity();


-- ===== 8. The stop on a double tap ===========================================
-- A trigger for any table: the same row by the same person within the last
-- 30 seconds is not added twice. A lock makes two taps at the same moment
-- wait for each other, so both cannot pass. Copied from Rhema.
-- Arguments: the column holding the author, and the column holding the time.

create function private.refuse_double()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author_column text := tg_argv[0];
  time_column   text := tg_argv[1];
  author        text := to_jsonb(new) ->> author_column;
  volatile      text[] := array['id', 'created_at', 'updated_at', 'recorded_at', 'sold_at', 'received_at'];
  this_row      jsonb := to_jsonb(new) - volatile;
  seen          boolean;
begin
  if author is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('double:' || tg_table_name || ':' || author || ':' || md5(this_row::text)));
  execute format(
    'select exists (select 1 from %I.%I t where t.%I::text = $1 and t.%I > now() - interval ''30 seconds'' and (to_jsonb(t) - $3) = $2)',
    tg_table_schema, tg_table_name, author_column, time_column
  ) into seen using author, this_row, volatile;
  if not seen then
    return new;
  end if;
  -- Quietly skip the copy: the first tap already saved it.
  return null;
end;
$$;

revoke execute on function private.refuse_double() from public, anon, authenticated;


-- ===== 9. Invitations ========================================================
-- The admin invites staff by email. Only an email with a waiting invitation
-- can make a sign in account. An invitation lasts 72 hours.

create table public.staff_invites (
  id            bigint generated always as identity primary key,
  place_id   bigint not null references public.places (id),
  email         text not null
                check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name     text not null check (length(trim(full_name)) between 2 and 120),
  role          public.staff_role not null,
  can_admin     boolean not null default false,
  invited_by    uuid references public.staff (id),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '72 hours',
  status        text not null default 'waiting'
                check (status in ('waiting', 'accepted', 'cancelled', 'replaced')),
  accepted_at   timestamptz
);

create unique index staff_invites_one_waiting on public.staff_invites (email)
  where status = 'waiting';
create index staff_invites_place_idx on public.staff_invites (place_id, created_at desc);

create trigger staff_invites_activity
  after insert or update on public.staff_invites
  for each row execute function private.write_activity();

-- Is there a waiting invitation for this email?
create function private.has_waiting_invite(person_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_invites
    where email = lower(trim(person_email))
      and status = 'waiting'
      and expires_at > now()
  );
$$;

-- Supabase's sign in service adds every new account to auth.users. This
-- refuses an email nobody invited, so strangers cannot make accounts.
create function private.only_invited_sign_ups()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'supabase_auth_admin' and not private.has_waiting_invite(new.email) then
    raise exception 'Pharmacy: this email has no waiting invitation' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function private.has_waiting_invite(text) from public, anon, authenticated;
revoke execute on function private.only_invited_sign_ups() from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.has_waiting_invite(text) to supabase_auth_admin;
grant execute on function private.only_invited_sign_ups() to supabase_auth_admin;

create trigger pharmacy_only_invited_sign_ups
  before insert on auth.users
  for each row execute function private.only_invited_sign_ups();


-- ===== 10. The lock screen PIN ===============================================
-- 4 digits, hashed with bcrypt. 5 wrong tries lock it, and then only a
-- fresh email code lets the person choose a new one.

-- When the person last signed in with an email code, from their token.
create function private.signed_in_at()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select to_timestamp(max((entry ->> 'timestamp')::double precision))
  from jsonb_array_elements(
    coalesce(
      nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr',
      '[]'::jsonb
    )
  ) as entry
  where jsonb_typeof(entry) = 'object' and (entry ->> 'timestamp') ~ '^[0-9]+(\.[0-9]+)?$';
$$;

create function private.set_my_pin(pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored    text;
  signed_in timestamptz;
begin
  if not private.is_active_staff() then
    raise exception 'Not signed in as active staff' using errcode = '42501';
  end if;
  if pin is null or pin !~ '^[0-9]{4}$' then
    raise exception 'The PIN must be 4 digits' using errcode = '22023';
  end if;

  select pin_hash into stored from public.staff
  where id = (select auth.uid())
  for update;

  -- Changing a PIN that exists needs an email code in the last 15 minutes,
  -- so somebody who picks up an unlocked phone cannot change it.
  if stored is not null then
    signed_in := private.signed_in_at();
    if signed_in is null or signed_in < now() - interval '15 minutes' then
      raise exception 'fresh_sign_in_needed' using errcode = '42501';
    end if;
  end if;

  update public.staff
  set pin_hash = extensions.crypt(pin, extensions.gen_salt('bf')),
      pin_failed_attempts = 0
  where id = (select auth.uid());
end;
$$;

-- 'ok', 'wrong', 'locked' or 'no_pin'.
create function private.check_my_pin(pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored   text;
  failures integer;
begin
  select s.pin_hash, s.pin_failed_attempts into stored, failures
  from public.staff s
  where s.id = (select auth.uid()) and s.is_active
  for update;

  if not found then
    raise exception 'Not signed in as active staff' using errcode = '42501';
  end if;
  if stored is null then
    return 'no_pin';
  end if;
  if failures >= 5 then
    return 'locked';
  end if;

  if pin is not null and extensions.crypt(pin, stored) = stored then
    if failures > 0 then
      update public.staff set pin_failed_attempts = 0 where id = (select auth.uid());
    end if;
    return 'ok';
  end if;

  update public.staff set pin_failed_attempts = failures + 1 where id = (select auth.uid());
  if failures + 1 >= 5 then
    return 'locked';
  end if;
  return 'wrong';
end;
$$;

-- 'none', 'set' or 'locked'.
create function private.my_pin_state()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when pin_hash is null then 'none'
      when pin_failed_attempts >= 5 then 'locked'
      else 'set'
    end
    from public.staff
    where id = (select auth.uid()) and is_active
  ), 'none');
$$;

create function private.agree_to_terms(terms text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if terms is null or terms !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return false;
  end if;
  update public.staff
     set terms_agreed_at = now(), terms_version = terms
   where id = (select auth.uid()) and is_active;
  return found;
end;
$$;


-- ===== 11. Inviting and managing staff (the admin) ===========================

-- Answers: invited, already_sent (a double tap), already_staff, suspended,
-- already_invited, not_available (the email is staff of another pharmacy;
-- which one is never said).
create function private.invite_staff(
  person_email text, person_name text, person_role public.staff_role, gives_admin boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_email text := lower(trim(person_email));
  mine        bigint := private.my_place();
  other       public.staff;
begin
  if not private.is_admin() then
    raise exception 'Only the admin can invite staff' using errcode = '42501';
  end if;
  if person_name is null or length(trim(person_name)) < 2 then
    raise exception 'A name is needed' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('invite:' || clean_email));

  if exists (
    select 1 from public.staff_invites
    where email = clean_email
      and invited_by = (select auth.uid())
      and created_at > now() - interval '30 seconds'
  ) then
    return 'already_sent';
  end if;

  select * into other from public.staff where lower(email) = clean_email;
  if found then
    if other.place_id <> mine then
      return 'not_available';
    end if;
    if other.is_active then
      return 'already_staff';
    end if;
    if other.revoked_at is null then
      return 'suspended';
    end if;
  end if;

  if exists (
    select 1 from public.staff_invites
    where email = clean_email and status = 'waiting' and expires_at > now()
  ) then
    if exists (
      select 1 from public.staff_invites
      where email = clean_email and status = 'waiting' and place_id <> mine
    ) then
      return 'not_available';
    end if;
    return 'already_invited';
  end if;

  update public.staff_invites set status = 'replaced'
  where email = clean_email and status = 'waiting';

  insert into public.staff_invites (place_id, email, full_name, role, can_admin, invited_by)
  values (mine, clean_email, trim(person_name), person_role,
          person_role = 'admin' or coalesce(gives_admin, false), (select auth.uid()));
  return 'invited';
end;
$$;

create function private.send_invite_again(invite_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.staff_invites;
begin
  if not private.is_admin() then
    raise exception 'Only the admin can send invitations' using errcode = '42501';
  end if;

  select * into invite from public.staff_invites
  where id = invite_id and place_id = private.my_place();
  if not found then
    raise exception 'No such invitation' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('invite:' || invite.email));

  if invite.status in ('accepted', 'replaced') then
    return 'not_needed';
  end if;
  if invite.status = 'waiting' and invite.expires_at > now() then
    return 'still_waiting';
  end if;
  if exists (select 1 from public.staff where lower(email) = invite.email and is_active) then
    return 'already_staff';
  end if;
  if exists (
    select 1 from public.staff_invites
    where email = invite.email and status = 'waiting' and id <> invite.id
  ) then
    return 'already_invited';
  end if;

  update public.staff_invites
  set status = 'waiting', created_at = now(), expires_at = now() + interval '72 hours',
      invited_by = (select auth.uid())
  where id = invite.id;
  return 'invited';
end;
$$;

create function private.cancel_invite(invite_id bigint, pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  pin_answer text;
begin
  if not private.is_admin() then
    raise exception 'Only the admin can cancel invitations' using errcode = '42501';
  end if;
  pin_answer := private.check_my_pin(pin);
  if pin_answer <> 'ok' then
    return case pin_answer when 'locked' then 'locked' else 'wrong_pin' end;
  end if;

  update public.staff_invites set status = 'cancelled'
  where id = invite_id and status = 'waiting' and place_id = private.my_place();
  return 'cancelled';
end;
$$;

-- The first sign in after an invitation turns it into a staff account.
create function private.accept_my_invite()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me_id  uuid := (select auth.uid());
  invite public.staff_invites;
begin
  if me_id is null then
    return false;
  end if;

  select i.* into invite
  from public.staff_invites i
  join auth.users u on lower(u.email) = i.email
  where u.id = me_id and i.status = 'waiting' and i.expires_at > now()
  for update of i;
  if not found then
    return false;
  end if;

  if exists (select 1 from public.staff where id = me_id) then
    -- A person removed from one pharmacy can only come back to the same one.
    update public.staff
    set full_name = invite.full_name, role = invite.role, can_admin = invite.can_admin, is_active = true,
        revoked_at = null, pin_hash = null, pin_failed_attempts = 0
    where id = me_id and place_id = invite.place_id;
    if not found then
      return false;
    end if;
  else
    insert into public.staff (id, place_id, full_name, email, role, can_admin)
    values (me_id, invite.place_id, invite.full_name, invite.email, invite.role, invite.can_admin);
  end if;

  update public.staff_invites set status = 'accepted', accepted_at = now()
  where id = invite.id;
  return true;
end;
$$;

-- suspend, unsuspend or revoke somebody. Any admin may do it to anybody, and
-- may revoke themselves (Anthony, 2026-12-22), always with their own PIN. The
-- last admin cannot go: the answer is last_admin. Two admins removing each
-- other at the same moment wait for one another here.
create function private.change_staff_access(person uuid, change text, pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  pin_answer text;
  target     public.staff;
begin
  perform pg_advisory_xact_lock(hashtext('place-admins:' || coalesce(private.my_place(), 0)));
  if not private.is_admin() then
    raise exception 'Only the admin can change staff access' using errcode = '42501';
  end if;
  if change not in ('suspend', 'unsuspend', 'revoke') then
    raise exception 'Unknown change' using errcode = '22023';
  end if;
  if person = (select auth.uid()) and change <> 'revoke' then
    return 'not_yourself';
  end if;

  pin_answer := private.check_my_pin(pin);
  if pin_answer <> 'ok' then
    return case pin_answer when 'locked' then 'locked' else 'wrong_pin' end;
  end if;

  perform pg_advisory_xact_lock(hashtext('staff-access:' || person::text));
  select * into target from public.staff
  where id = person and place_id = private.my_place();
  if not found then
    raise exception 'No such staff member' using errcode = '22023';
  end if;

  if change <> 'unsuspend' and target.can_admin and target.is_active and not exists (
    select 1 from public.staff
    where place_id = target.place_id and can_admin and is_active and id <> person
  ) then
    return 'last_admin';
  end if;

  if change = 'suspend' then
    if not target.is_active then return 'already'; end if;
    update public.staff set is_active = false where id = person;
  elsif change = 'unsuspend' then
    if target.is_active or target.revoked_at is not null then return 'already'; end if;
    update public.staff set is_active = true where id = person;
  else
    if target.revoked_at is not null then return 'already'; end if;
    update public.staff set is_active = false, revoked_at = now() where id = person;
  end if;
  return 'done';
end;
$$;


-- ===== 12. Who is online =====================================================
-- A "stretch" starts at every sign in, unlock, or return after 10 quiet
-- minutes. The app says "seen" every 3 minutes while it is open.

create table public.staff_sessions (
  id            bigint generated always as identity primary key,
  place_id   bigint not null references public.places (id),
  staff_id      uuid not null references public.staff (id),
  started_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  ended_at      timestamptz
);

create index staff_sessions_staff_idx on public.staff_sessions (staff_id, started_at desc);
create index staff_sessions_place_idx on public.staff_sessions (place_id, started_at desc);

create function private.note_presence(kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me_id   uuid := (select auth.uid());
  mine    bigint := private.my_place();
  open_id bigint;
begin
  if mine is null then
    return;
  end if;
  if kind not in ('start', 'seen', 'end') then
    raise exception 'Unknown kind' using errcode = '22023';
  end if;

  select id into open_id from public.staff_sessions
  where staff_id = me_id and ended_at is null
  order by started_at desc limit 1;

  if kind = 'start' then
    update public.staff_sessions set ended_at = last_seen_at
    where staff_id = me_id and ended_at is null;
    insert into public.staff_sessions (place_id, staff_id) values (mine, me_id);
  elsif kind = 'seen' then
    if open_id is not null and exists (
      select 1 from public.staff_sessions
      where id = open_id and last_seen_at < now() - interval '10 minutes'
    ) then
      update public.staff_sessions set ended_at = last_seen_at where id = open_id;
      open_id := null;
    end if;
    if open_id is null then
      insert into public.staff_sessions (place_id, staff_id) values (mine, me_id);
    else
      update public.staff_sessions set last_seen_at = now() where id = open_id;
    end if;
  elsif open_id is not null then
    update public.staff_sessions set last_seen_at = now(), ended_at = now() where id = open_id;
  end if;
end;
$$;


-- ===== 13. The time a save was made with no network ==========================
-- After an upload from the phone's waiting list, the app tells the database
-- when it was really saved. Only the caller's own newest line can be marked.

create function private.mark_offline_save(tbl text, rid text, saved_at timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me      uuid := (select auth.uid());
  line_id bigint;
begin
  if me is null or not private.is_active_staff() then
    raise exception 'Only active staff can do this' using errcode = '42501';
  end if;

  select l.id into line_id
  from public.activity_log l
  where l.actor_id = me and l.action = 'insert' and l.table_name = tbl
    and l.record_id = rid and l.saved_on_device_at is null
    and l.happened_at > now() - interval '1 day'
  order by l.id desc
  limit 1
  for update;

  if line_id is null then
    return false;
  end if;

  update public.activity_log l
  set saved_on_device_at = saved_at
  where l.id = line_id
    and saved_at < l.happened_at
    and saved_at > l.happened_at - interval '30 days';
  return found;
end;
$$;


-- ===== 14. Starting a new pharmacy (StellaXafe only) ==========================
-- Makes the pharmacy and invites its admin. Only the service key can run
-- it (a GitHub workflow, never the app), so no signed in person can make a
-- pharmacy. Returns the new pharmacy's id.

create function private.start_place(place_name text, admin_email text, admin_name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  insert into public.places (name) values (trim(place_name)) returning id into new_id;
  update public.staff_invites set status = 'replaced'
  where email = lower(trim(admin_email)) and status = 'waiting';
  insert into public.staff_invites (place_id, email, full_name, role)
  values (new_id, lower(trim(admin_email)), trim(admin_name), 'admin');
  return new_id;
end;
$$;

revoke execute on function private.start_place(text, text, text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant  execute on function private.start_place(text, text, text) to service_role;


-- ===== 15. Grants: which actions are possible at all ==========================
-- Then the RLS rules in section 16 decide which rows.

revoke all on public.places, public.staff, public.staff_invites,
              public.staff_sessions, public.activity_log
  from anon, authenticated;

grant select on public.places to authenticated;
grant update (name, address, area, state, phone, whatsapp) on public.places to authenticated;

-- Staff: everything except the PIN columns can be read. Changes go through
-- the functions above, never straight to the table.
grant select (id, place_id, full_name, email, role, can_admin, is_active, revoked_at,
              terms_agreed_at, terms_version, created_at, updated_at)
  on public.staff to authenticated;
grant update (full_name, role, can_admin) on public.staff to authenticated;

grant select on public.staff_invites to authenticated;
grant select on public.staff_sessions to authenticated;
grant select on public.activity_log to authenticated;

revoke execute on function private.signed_in_at()                          from public, anon;
revoke execute on function private.set_my_pin(text)                        from public, anon;
revoke execute on function private.check_my_pin(text)                      from public, anon;
revoke execute on function private.my_pin_state()                          from public, anon;
revoke execute on function private.agree_to_terms(text)                    from public, anon;
revoke execute on function private.invite_staff(text, text, public.staff_role, boolean) from public, anon;
revoke execute on function private.send_invite_again(bigint)               from public, anon;
revoke execute on function private.cancel_invite(bigint, text)             from public, anon;
revoke execute on function private.accept_my_invite()                      from public, anon;
revoke execute on function private.change_staff_access(uuid, text, text)   from public, anon;
revoke execute on function private.note_presence(text)                     from public, anon;
revoke execute on function private.mark_offline_save(text, text, timestamptz) from public, anon;
grant  execute on function private.signed_in_at()                          to authenticated;
grant  execute on function private.set_my_pin(text)                        to authenticated;
grant  execute on function private.check_my_pin(text)                      to authenticated;
grant  execute on function private.my_pin_state()                          to authenticated;
grant  execute on function private.agree_to_terms(text)                    to authenticated;
grant  execute on function private.invite_staff(text, text, public.staff_role, boolean) to authenticated;
grant  execute on function private.send_invite_again(bigint)               to authenticated;
grant  execute on function private.cancel_invite(bigint, text)             to authenticated;
grant  execute on function private.accept_my_invite()                      to authenticated;
grant  execute on function private.change_staff_access(uuid, text, text)   to authenticated;
grant  execute on function private.note_presence(text)                     to authenticated;
grant  execute on function private.mark_offline_save(text, text, timestamptz) to authenticated;


-- ===== 16. Row level security (RLS) ==========================================

alter table public.places     enable row level security;
alter table public.staff          enable row level security;
alter table public.staff_invites  enable row level security;
alter table public.staff_sessions enable row level security;
alter table public.activity_log   enable row level security;

-- A person sees their own pharmacy only. The admin edits its profile.
create policy places_read on public.places
  for select to authenticated
  using (id = (select private.my_place()));
create policy places_admin_update on public.places
  for update to authenticated
  using (id = (select private.my_place()) and (select private.is_admin()))
  with check (id = (select private.my_place()) and (select private.is_admin()));

-- Staff see colleagues in their own pharmacy. The admin changes a name, a
-- role or admin access. On their own row the admin access stays, so nobody
-- loses it by a slip of the finger.
create policy staff_read on public.staff
  for select to authenticated
  using (place_id = (select private.my_place()));
create policy staff_admin_update on public.staff
  for update to authenticated
  using (place_id = (select private.my_place()) and (select private.is_admin()))
  with check (
    place_id = (select private.my_place()) and (select private.is_admin())
    and (id <> (select auth.uid()) or can_admin)
  );

create policy staff_invites_read on public.staff_invites
  for select to authenticated
  using (place_id = (select private.my_place()) and (select private.is_admin()));

-- Each person sees their own stretches; the admin sees the pharmacy's.
create policy staff_sessions_read on public.staff_sessions
  for select to authenticated
  using (
    place_id = (select private.my_place())
    and (staff_id = (select auth.uid()) or (select private.is_admin()))
  );

-- The activity log: the admin reads their pharmacy's lines.
create policy activity_log_read on public.activity_log
  for select to authenticated
  using (place_id = (select private.my_place()) and (select private.is_admin()));


-- ===== 17. The public doors ==================================================
-- Thin wrappers the app calls. Each runs as the caller (security invoker)
-- and passes straight to the private function, which does every check.

create function public.set_my_pin(pin text)
returns void language sql security invoker set search_path = ''
as $$ select private.set_my_pin(pin); $$;

create function public.check_my_pin(pin text)
returns text language sql security invoker set search_path = ''
as $$ select private.check_my_pin(pin); $$;

create function public.my_pin_state()
returns text language sql stable security invoker set search_path = ''
as $$ select private.my_pin_state(); $$;

create function public.agree_to_terms(terms text)
returns boolean language sql security invoker set search_path = ''
as $$ select private.agree_to_terms(terms); $$;

create function public.invite_staff(
  person_email text, person_name text, person_role public.staff_role, gives_admin boolean default false
)
returns text language sql security invoker set search_path = ''
as $$ select private.invite_staff(person_email, person_name, person_role, gives_admin); $$;

create function public.send_invite_again(invite_id bigint)
returns text language sql security invoker set search_path = ''
as $$ select private.send_invite_again(invite_id); $$;

create function public.cancel_invite(invite_id bigint, pin text)
returns text language sql security invoker set search_path = ''
as $$ select private.cancel_invite(invite_id, pin); $$;

create function public.accept_my_invite()
returns boolean language sql security invoker set search_path = ''
as $$ select private.accept_my_invite(); $$;

create function public.change_staff_access(person uuid, change text, pin text)
returns text language sql security invoker set search_path = ''
as $$ select private.change_staff_access(person, change, pin); $$;

create function public.note_presence(kind text)
returns void language sql security invoker set search_path = ''
as $$ select private.note_presence(kind); $$;

create function public.mark_offline_save(tbl text, rid text, saved_at timestamptz)
returns boolean language sql security invoker set search_path = ''
as $$ select private.mark_offline_save(tbl, rid, saved_at); $$;

revoke execute on function public.set_my_pin(text)                        from public, anon;
revoke execute on function public.check_my_pin(text)                      from public, anon;
revoke execute on function public.my_pin_state()                          from public, anon;
revoke execute on function public.agree_to_terms(text)                    from public, anon;
revoke execute on function public.invite_staff(text, text, public.staff_role, boolean) from public, anon;
revoke execute on function public.send_invite_again(bigint)               from public, anon;
revoke execute on function public.cancel_invite(bigint, text)             from public, anon;
revoke execute on function public.accept_my_invite()                      from public, anon;
revoke execute on function public.change_staff_access(uuid, text, text)   from public, anon;
revoke execute on function public.note_presence(text)                     from public, anon;
revoke execute on function public.mark_offline_save(text, text, timestamptz) from public, anon;
grant  execute on function public.set_my_pin(text)                        to authenticated;
grant  execute on function public.check_my_pin(text)                      to authenticated;
grant  execute on function public.my_pin_state()                          to authenticated;
grant  execute on function public.agree_to_terms(text)                    to authenticated;
grant  execute on function public.invite_staff(text, text, public.staff_role, boolean) to authenticated;
grant  execute on function public.send_invite_again(bigint)               to authenticated;
grant  execute on function public.cancel_invite(bigint, text)             to authenticated;
grant  execute on function public.accept_my_invite()                      to authenticated;
grant  execute on function public.change_staff_access(uuid, text, text)   to authenticated;
grant  execute on function public.note_presence(text)                     to authenticated;
grant  execute on function public.mark_offline_save(text, text, timestamptz) to authenticated;
