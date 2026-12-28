-- =============================================================================
-- 20261222120000_place_setup.sql
--
-- What this is: how a new place (a pharmacy, a laboratory, a clinic or a
-- hospital) is opened. StellaXafe makes a setup code. The person opening the
-- place types it, says what the place is, and becomes its first admin. What
-- the place is decides which parts of the app it can ever use.
--
-- Why: Anthony, 2026-12-22 (request 357): "it becomes one app, but on
-- registration, depending on what you choose, that's what you get to see...
-- if you choose pharmacy, there's no way you will ever be able to see the
-- entire hospital." And: "We'll have to be the one to open it. That's why we
-- call it a setup... Anybody setting up the account is an admin
-- automatically." Later the same day: "you don't ask the code together with
-- the name and email, just only the code... The code can only be used once.
-- It's more like redeeming the code. There's no need for 24 hours... If you
-- come back and we access it through another phone, you can come back and
-- click login, put in your email and get the code again... If the code is
-- wrong 3 times, then delay by 30 minutes."
--
-- Rules:
--   - Only StellaXafe (the service key) makes or cancels a code. The code is
--     shown once, when it is made; only a scrambled copy is kept.
--   - A code is redeemed once: when the person signs in with the code sent to
--     their email. From then on the setup is theirs, on any phone, with no
--     time limit, and the setup code is dead. No code, no place.
--   - Until then the same code may be typed again with another email, so a
--     misspelt email never wastes a code.
--   - 3 wrong codes, then that visitor waits 30 minutes.
--   - What the place is never changes from inside the app.
--   - A place has only its own parts. A laboratory cannot read or write a
--     medicine, whatever the screen shows, and cannot hold a pharmacist.
--   - A place always keeps at least one admin.
--   - Somebody removed from one place may open another (StellaXafe opens a
--     place, hands it over, is removed, and opens the next). The old place
--     keeps their name for its history.
--
-- Never: let a signed in person, or a stranger, make a code or a place
-- without one. Never answer a code from the app itself: only the Worker may
-- ask, with its own secret, so wrong tries are counted by visitor.
--
-- Undo: supabase/rollbacks/20261222120000_place_setup.down.sql
-- =============================================================================


-- ===== 1. What a place is ====================================================

create type public.place_kind as enum (
  'pharmacy',         -- a pharmacy shop on its own
  'clinic_pharmacy',  -- a pharmacy inside a clinic: adds doctors
  'laboratory',       -- a laboratory on its own
  'clinic_laboratory',-- a laboratory inside a clinic: adds doctors
  'hospital'          -- a hospital or a full clinic: everything
);

-- Not in the list of columns anybody may update (foundation, section 15), so
-- it cannot be changed from the app, by an admin either.
alter table public.places add column kind public.place_kind not null default 'pharmacy';

-- The parts each kind has. Every lock below asks this one function.
create function private.kind_has(place public.place_kind, part text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case part
    when 'medicines' then place in ('pharmacy', 'clinic_pharmacy', 'hospital')
    when 'laboratory' then place in ('laboratory', 'clinic_laboratory', 'hospital')
    when 'doctors'   then place in ('clinic_pharmacy', 'clinic_laboratory', 'hospital')
    when 'wards'     then place = 'hospital'
    else false
  end;
$$;

-- Does the signed in person's place have this part?
create function private.place_has(part text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select private.kind_has(p.kind, part) from public.places p
    where p.id = private.my_place()
  ), false);
$$;

-- Which kinds can be opened today. Only the pharmacy shop is built. Each
-- later step of the plan adds its kind here.
create function private.kind_is_open(place public.place_kind)
returns boolean
language sql
immutable
set search_path = ''
as $$ select place in ('pharmacy'); $$;

revoke execute on function private.kind_has(public.place_kind, text)  from public, anon, authenticated;
revoke execute on function private.kind_is_open(public.place_kind)    from public, anon, authenticated;
revoke execute on function private.place_has(text)                    from public, anon;
grant  execute on function private.place_has(text)                    to authenticated;


-- ===== 2. The lock on the medicine list ======================================

create or replace function private.can_manage_medicines()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.place_has('medicines')
     and private.has_role(array['admin', 'pharmacist']::public.staff_role[]);
$$;

-- Whatever writes a medicine or a barcode, the place must have medicines.
create function private.needs_medicines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.places p
    where p.id = new.place_id and private.kind_has(p.kind, 'medicines')
  ) then
    raise exception 'This place does not have a pharmacy' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function private.needs_medicines() from public, anon, authenticated;

create trigger medicines_needs_part before insert or update of place_id on public.medicines
  for each row execute function private.needs_medicines();
create trigger medicine_barcodes_needs_part before insert or update of place_id on public.medicine_barcodes
  for each row execute function private.needs_medicines();

alter policy medicines_read on public.medicines using (
  place_id = (select private.my_place())
  and (select private.place_has('medicines'))
  and (status = 'standard' or added_by = (select auth.uid()) or (select private.can_manage_medicines()))
);
alter policy medicine_barcodes_read on public.medicine_barcodes using (
  place_id = (select private.my_place()) and (select private.place_has('medicines'))
);


-- ===== 3. The lock on roles ==================================================
-- A pharmacist, sales or store keeper belongs only where there is a
-- pharmacy. An admin belongs everywhere. Checked on people and invitations.

create function private.role_fits_place()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role <> 'admin' and not exists (
    select 1 from public.places p
    where p.id = new.place_id and private.kind_has(p.kind, 'medicines')
  ) then
    raise exception 'This place does not have that role' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke execute on function private.role_fits_place() from public, anon, authenticated;

create trigger staff_role_fits before insert or update of role, place_id on public.staff
  for each row execute function private.role_fits_place();
create trigger staff_invites_role_fits before insert or update of role, place_id on public.staff_invites
  for each row execute function private.role_fits_place();


-- ===== 4. A place always keeps an admin ======================================
-- However it is tried (removed, suspended, admin access taken away), and also
-- when two people try it at the same moment: the second waits for the first,
-- then is refused.

create function private.keep_one_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.can_admin and old.is_active
     and (not new.can_admin or not new.is_active or new.place_id <> old.place_id) then
    perform pg_advisory_xact_lock(hashtext('place-admins:' || old.place_id));
    if not exists (
      select 1 from public.staff
      where place_id = old.place_id and can_admin and is_active and id <> old.id
    ) then
      raise exception 'A place needs at least one admin' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.keep_one_admin() from public, anon, authenticated;

-- Triggers run in the order of their names, so this one runs after
-- staff_admin_follows_role and sees the final can_admin.
create trigger staff_keep_one_admin before update on public.staff
  for each row execute function private.keep_one_admin();


-- ===== 5. People who moved on ================================================
-- When somebody removed from a place opens another, the first place keeps
-- their name, so its history never shows a nameless line.

create table public.past_staff (
  place_id   bigint not null references public.places (id),
  staff_id   uuid not null references public.staff (id),
  full_name  text not null,
  role       public.staff_role not null,
  moved_at   timestamptz not null default now(),
  primary key (place_id, staff_id)
);

create index past_staff_staff_idx on public.past_staff (staff_id);

revoke all on public.past_staff from anon, authenticated;
alter table public.past_staff enable row level security;
grant select on public.past_staff to authenticated;

create policy past_staff_read on public.past_staff
  for select to authenticated
  using (place_id = (select private.my_place()) and (select private.is_admin()));


-- ===== 6. Setup codes =======================================================
-- In the private area: the app cannot reach these tables at all.

create table private.setup_codes (
  id            bigint generated always as identity primary key,
  -- Scrambled (SHA-256). The code itself is never kept.
  code_hash     text not null unique,
  -- Who it is for, in StellaXafe's words ("Goodlife Pharmacy, Sapele").
  label         text not null check (length(trim(label)) between 2 and 120),
  -- What was paid for. Empty: the person chooses from every kind.
  only_kind     public.place_kind,
  created_at    timestamptz not null default now(),
  cancelled_at  timestamptz,
  -- The email it was typed with. It can still change until it is redeemed.
  given_email   text,
  given_at      timestamptz,
  -- When the owner of that email signed in. Theirs alone from then on.
  redeemed_at   timestamptz,
  -- The place it opened.
  place_id      bigint references public.places (id),
  finished_at   timestamptz,
  check ((given_at is null) = (given_email is null)),
  check (redeemed_at is null or given_at is not null),
  check ((finished_at is null) = (place_id is null)),
  check (finished_at is null or redeemed_at is not null)
);

create index setup_codes_email_idx on private.setup_codes (given_email) where finished_at is null;
create index setup_codes_place_idx on private.setup_codes (place_id);

-- One line for each visitor (scrambled address) who typed a wrong code.
create table private.setup_visitors (
  visitor        text primary key,
  wrong          integer not null,
  last_wrong_at  timestamptz not null,
  -- Set at the 3rd wrong code: nothing is looked at before this time.
  wait_until     timestamptz
);

create index setup_visitors_time_idx on private.setup_visitors (last_wrong_at);

alter table private.setup_codes       enable row level security;
alter table private.setup_visitors    enable row level security;
revoke all on private.setup_codes, private.setup_visitors from public, anon, authenticated, service_role;


-- ===== 7. StellaXafe makes and cancels a code ================================

create function private.scramble(words text)
returns text
language sql
immutable
set search_path = ''
as $$ select encode(extensions.digest(words, 'sha256'), 'hex'); $$;

-- Answers the code, once: SX-XXXX-XXXX. No 0, O, 1, I or L, so it can be
-- read out on the phone. 256 is not a multiple of 31, so numbers of 248 and
-- over are thrown away, and every letter is as likely as the next.
create function private.make_setup_code(code_label text, paid_for public.place_kind default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  body text := '';
  one  integer;
  code text;
begin
  if paid_for is not null and not private.kind_is_open(paid_for) then
    raise exception 'That kind of place cannot be opened yet' using errcode = '22023';
  end if;
  while length(body) < 8 loop
    one := get_byte(extensions.gen_random_bytes(1), 0);
    if one < 248 then
      body := body || substr(letters, one % 31 + 1, 1);
    end if;
  end loop;
  code := 'SX-' || left(body, 4) || '-' || right(body, 4);
  insert into private.setup_codes (code_hash, label, only_kind)
  values (private.scramble(code), trim(code_label), paid_for);
  return code;
end;
$$;

-- Answers cancelled, already_open (the place exists) or not_found.
create function private.cancel_setup_code(code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_now private.setup_codes;
begin
  select * into row_now from private.setup_codes
  where code_hash = private.scramble(upper(trim(code))) for update;
  if not found then return 'not_found'; end if;
  if row_now.finished_at is not null then return 'already_open'; end if;
  update private.setup_codes set cancelled_at = coalesce(cancelled_at, now()) where id = row_now.id;
  return 'cancelled';
end;
$$;

revoke execute on function private.scramble(text)                                  from public, anon, authenticated;
revoke execute on function private.make_setup_code(text, public.place_kind)        from public, anon, authenticated;
revoke execute on function private.cancel_setup_code(text)                         from public, anon, authenticated;
grant  execute on function private.make_setup_code(text, public.place_kind)        to service_role;
grant  execute on function private.cancel_setup_code(text)                         to service_role;


-- ===== 8. The Worker hands in a code =========================================
-- Before sign in, so the caller is nobody yet. The Worker proves itself with
-- the secret kept in Supabase's vault under 'app_server_secret'. Two steps:
--   check_setup_code   is this code good? Nothing is used up.
--   open_setup_code    the same code with the person's email, which may then
--                      ask for a sign in code.
-- The answers, as {"answer": ...}:
--   ok            carry on
--   not_right     no such code, cancelled or already redeemed (all look the
--                 same), with tries_left
--   wait          3 wrong codes, with the minutes left
--   has_place     this email already works in a place
--   has_setup     this email has another setup to finish first

create function private.is_app_server(given text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select given is not null and length(given) >= 32 and exists (
    select 1 from vault.decrypted_secrets
    where name = 'app_server_secret' and decrypted_secret = given
  );
$$;

-- Looks a code up for one visitor and counts the wrong ones. When it is good
-- the answer carries its id, and the code stays locked until the end, so two
-- people typing it at the same moment take turns.
create function private.try_setup_code(code text, visitor text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  who     text := private.scramble(coalesce(try_setup_code.visitor, 'unknown'));
  seen    private.setup_visitors;
  found_id bigint;
  tries   integer;
begin
  -- One at a time for each visitor, so many tries at once are still counted.
  perform pg_advisory_xact_lock(hashtext('setup-visitor:' || who));
  delete from private.setup_visitors v where v.last_wrong_at < now() - interval '1 day';

  select * into seen from private.setup_visitors v where v.visitor = who;
  if seen.wait_until > now() then
    return jsonb_build_object('answer', 'wait',
      'minutes', ceil(extract(epoch from seen.wait_until - now()) / 60));
  end if;
  -- 200 wrong codes in an hour from everybody together is an attack.
  if (select coalesce(sum(v.wrong), 0) from private.setup_visitors v
      where v.last_wrong_at > now() - interval '1 hour') >= 200 then
    return jsonb_build_object('answer', 'wait', 'minutes', 60);
  end if;

  select c.id into found_id from private.setup_codes c
  where c.code_hash = private.scramble(upper(trim(try_setup_code.code)))
    and c.cancelled_at is null and c.redeemed_at is null
  for update;
  if found then
    return jsonb_build_object('answer', 'ok', 'id', found_id);
  end if;

  -- Wrong. A wait that is over, or 30 quiet minutes, starts the count again.
  tries := case
    when seen.wait_until is null and seen.last_wrong_at > now() - interval '30 minutes' then seen.wrong + 1
    else 1
  end;
  insert into private.setup_visitors as v (visitor, wrong, last_wrong_at, wait_until)
  values (who, tries, now(), case when tries >= 3 then now() + interval '30 minutes' end)
  on conflict on constraint setup_visitors_pkey do update
    set wrong = excluded.wrong, last_wrong_at = excluded.last_wrong_at, wait_until = excluded.wait_until;
  if tries >= 3 then
    return jsonb_build_object('answer', 'wait', 'minutes', 30);
  end if;
  return jsonb_build_object('answer', 'not_right', 'tries_left', 3 - tries);
end;
$$;

create function private.check_setup_code(secret text, code text, visitor text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_app_server(secret) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return private.try_setup_code(code, visitor) - 'id';
end;
$$;

create function private.open_setup_code(secret text, code text, person_email text, visitor text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_email text := lower(trim(person_email));
  tried       jsonb;
begin
  if not private.is_app_server(secret) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if clean_email is null or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(clean_email) > 254 then
    raise exception 'An email is needed' using errcode = '22023';
  end if;

  tried := private.try_setup_code(code, visitor);
  if tried ->> 'answer' <> 'ok' then return tried; end if;

  -- Somebody suspended still belongs to their place. Only a person who was
  -- removed may open another.
  if exists (select 1 from public.staff where lower(email) = clean_email and revoked_at is null)
     or exists (select 1 from public.staff_invites
                where email = clean_email and status = 'waiting' and expires_at > now()) then
    return jsonb_build_object('answer', 'has_place');
  end if;
  if exists (select 1 from private.setup_codes
             where given_email = clean_email and redeemed_at is not null
               and finished_at is null and cancelled_at is null) then
    return jsonb_build_object('answer', 'has_setup');
  end if;

  -- One code for one email: an earlier one never redeemed is let go.
  update private.setup_codes set given_email = null, given_at = null
  where given_email = clean_email and redeemed_at is null and id <> (tried ->> 'id')::bigint;
  update private.setup_codes set given_email = clean_email, given_at = now()
  where id = (tried ->> 'id')::bigint;
  return jsonb_build_object('answer', 'ok');
end;
$$;

revoke execute on function private.is_app_server(text) from public, anon, authenticated;
revoke execute on function private.try_setup_code(text, text) from public, anon, authenticated;
revoke execute on function private.check_setup_code(text, text, text) from public, anon, authenticated;
revoke execute on function private.open_setup_code(text, text, text, text) from public, anon, authenticated;

-- The doors open to somebody not signed in. They stand in a hidden schema
-- the website's API does not show, the same way as Rhema's messenger doors.
-- Without the Worker's secret they refuse before they look at anything.
create schema setup_door;
revoke all on schema setup_door from public;
grant usage on schema setup_door to anon;

create function setup_door.check_code(secret text, code text, visitor text)
returns jsonb language sql security definer set search_path = ''
as $$ select private.check_setup_code(secret, code, visitor); $$;

create function setup_door.open_code(secret text, code text, person_email text, visitor text)
returns jsonb language sql security definer set search_path = ''
as $$ select private.open_setup_code(secret, code, person_email, visitor); $$;

create function public.check_setup_code(secret text, code text, visitor text)
returns jsonb language sql security invoker set search_path = ''
as $$ select setup_door.check_code(secret, code, visitor); $$;

create function public.open_setup_code(secret text, code text, person_email text, visitor text)
returns jsonb language sql security invoker set search_path = ''
as $$ select setup_door.open_code(secret, code, person_email, visitor); $$;

revoke execute on function setup_door.check_code(text, text, text)          from public, authenticated;
revoke execute on function setup_door.open_code(text, text, text, text)     from public, authenticated;
revoke execute on function public.check_setup_code(text, text, text)        from public, authenticated;
revoke execute on function public.open_setup_code(text, text, text, text)   from public, authenticated;
grant  execute on function setup_door.check_code(text, text, text)          to anon;
grant  execute on function setup_door.open_code(text, text, text, text)     to anon;
grant  execute on function public.check_setup_code(text, text, text)        to anon;
grant  execute on function public.open_setup_code(text, text, text, text)   to anon;


-- ===== 9. Who may make a sign in account =====================================
-- An invited person (as before), or the person whose email came with a good
-- setup code.

create function private.has_open_setup(person_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.setup_codes
    where given_email = lower(trim(person_email))
      and finished_at is null and cancelled_at is null
  );
$$;

create or replace function private.only_invited_sign_ups()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'supabase_auth_admin'
     and not private.has_waiting_invite(new.email)
     and not private.has_open_setup(new.email) then
    raise exception 'This email has no waiting invitation' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function private.has_open_setup(text) from public, anon, authenticated;
grant  execute on function private.has_open_setup(text) to supabase_auth_admin;


-- ===== 10. Opening the place =================================================

-- Makes the place, with the starter medicine list if it has a pharmacy.
create function private.new_place(place_name text, place public.place_kind)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  insert into public.places (name, kind) values (trim(place_name), place) returning id into new_id;
  if private.kind_has(place, 'medicines') then
    insert into public.medicines (place_id, name, strength, unit, kind, status, source)
    select new_id, s.name, s.strength, s.unit, s.kind, 'standard', 'starter'
    from private.starter_medicines s
    order by s.id;
  end if;
  return new_id;
end;
$$;

revoke execute on function private.new_place(text, public.place_kind) from public, anon, authenticated;

-- The signed in person's own setup, or null: what the code was paid for, and
-- which kinds can be opened today. The first time it is asked, the code is
-- redeemed: the email is proved to be theirs, and the code works for nobody
-- again. After that it answers the same on any phone they sign in on.
create function private.my_setup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code private.setup_codes;
begin
  if exists (select 1 from public.staff s
             where s.id = (select auth.uid()) and s.revoked_at is null) then
    return null;
  end if;
  select c.* into code from private.setup_codes c
  join auth.users u on lower(u.email) = c.given_email
  where u.id = (select auth.uid()) and c.finished_at is null and c.cancelled_at is null
  order by c.redeemed_at nulls last, c.given_at desc
  limit 1
  for update of c;
  if not found then return null; end if;
  update private.setup_codes set redeemed_at = now() where id = code.id and redeemed_at is null;
  return jsonb_build_object(
    'only_kind', code.only_kind,
    'open_kinds', (select jsonb_agg(k) from unnest(enum_range(null::public.place_kind)) k
                   where private.kind_is_open(k))
  );
end;
$$;

-- Answers done, not_open (no code, or it was cancelled), has_place,
-- kind_not_open or kind_not_paid. A second tap answers done and makes nothing.
create function private.finish_setup(
  person_name text, place_name text, place public.place_kind,
  place_state text default null, place_phone text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me_id   uuid := (select auth.uid());
  my_mail text;
  mine    public.staff;
  code    private.setup_codes;
  new_id  bigint;
begin
  if me_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if person_name is null or length(trim(person_name)) not between 2 and 120 then
    raise exception 'A name is needed' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('setup:' || me_id::text));
  select lower(email) into my_mail from auth.users where id = me_id;

  select * into mine from public.staff where id = me_id for update;
  if found and mine.revoked_at is null then
    if exists (select 1 from private.setup_codes
               where place_id = mine.place_id and given_email = my_mail
                 and finished_at > now() - interval '10 minutes') then
      return 'done';
    end if;
    return 'has_place';
  end if;

  select * into code from private.setup_codes
  where given_email = my_mail and redeemed_at is not null and finished_at is null and cancelled_at is null
  order by redeemed_at limit 1
  for update;
  if not found then return 'not_open'; end if;
  if code.only_kind is not null and code.only_kind <> place then return 'kind_not_paid'; end if;
  if place is null or not private.kind_is_open(place) then return 'kind_not_open'; end if;

  new_id := private.new_place(place_name, place);
  update public.places
  set state = nullif(trim(place_state), ''), phone = nullif(trim(place_phone), '')
  where id = new_id;

  if mine.id is null then
    insert into public.staff (id, place_id, full_name, email, role)
    values (me_id, new_id, trim(person_name), my_mail, 'admin');
  else
    -- Removed from another place before: that place keeps the name.
    insert into public.past_staff (place_id, staff_id, full_name, role)
    values (mine.place_id, mine.id, mine.full_name, mine.role)
    on conflict (place_id, staff_id)
      do update set full_name = excluded.full_name, role = excluded.role, moved_at = now();
    update public.staff
    set place_id = new_id, full_name = trim(person_name), role = 'admin', is_active = true,
        revoked_at = null, pin_hash = null, pin_failed_attempts = 0
    where id = me_id;
  end if;

  update private.setup_codes set place_id = new_id, finished_at = now() where id = code.id;
  return 'done';
end;
$$;

revoke execute on function private.my_setup() from public, anon;
revoke execute on function private.finish_setup(text, text, public.place_kind, text, text) from public, anon;
grant  execute on function private.my_setup() to authenticated;
grant  execute on function private.finish_setup(text, text, public.place_kind, text, text) to authenticated;

create function public.my_setup()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.my_setup(); $$;

create function public.finish_setup(
  person_name text, place_name text, place public.place_kind,
  place_state text default null, place_phone text default null
)
returns text language sql security invoker set search_path = ''
as $$ select private.finish_setup(person_name, place_name, place, place_state, place_phone); $$;

revoke execute on function public.my_setup() from public, anon;
revoke execute on function public.finish_setup(text, text, public.place_kind, text, text) from public, anon;
grant  execute on function public.my_setup() to authenticated;
grant  execute on function public.finish_setup(text, text, public.place_kind, text, text) to authenticated;


-- ===== 11. The old way in is closed ==========================================
-- start_place made a place with no code. A code is now the only way.

drop function private.start_place(text, text, text);
