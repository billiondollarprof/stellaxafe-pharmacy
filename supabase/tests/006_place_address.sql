-- =============================================================================
-- 006_place_address.sql: tests for the country and the address of a place.
--
-- What this proves: the setup saves the whole address; it still opens a place
-- without one, in Nigeria; the public cannot run it; the admin can change the
-- address, a colleague cannot, and neither can another place's admin.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

create function pg_temp.be(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who)::text, true);
$$;

-- Three people with a redeemed code each, ready to open a place.
insert into private.setup_codes (code_hash, label, given_email, given_at, redeemed_at)
select md5(n::text), 'Made up ' || n, 'six' || n || '@test.pharmacy', now(), now() from generate_series(1, 2) n;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000601', 'six1@test.pharmacy'),
  ('00000000-0000-0000-0000-000000000602', 'six2@test.pharmacy');


-- ===== 1. Only somebody signed in may open a place ===========================
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.proname = 'finish_setup' loop
    if has_function_privilege('anon', f, 'execute') then
      raise exception 'FAIL 1: the public can run %', f;
    end if;
    if not has_function_privilege('authenticated', f, 'execute') then
      raise exception 'FAIL 1: a signed in person cannot run %', f;
    end if;
  end loop;
  if (select count(*) from pg_proc where proname = 'finish_setup') <> 2 then
    raise exception 'FAIL 1: an old version of the setup is still there';
  end if;
end $$;
\echo 'PASS 1: only somebody signed in opens a place, and one version is left'


-- ===== 2. The whole address is saved, spaces trimmed =========================
select pg_temp.be('00000000-0000-0000-0000-000000000601');
set local role authenticated;
do $$
declare p public.places;
begin
  if public.finish_setup('Made Up One', 'Address Pharmacy', 'pharmacy', 'Rivers', '08000000000',
                         'Nigeria', 'Obio/Akpor', ' 1 Made Up Road, Rumuola ') <> 'done' then
    raise exception 'FAIL 2: the place was not opened';
  end if;
  select * into p from public.places;
  if (p.country, p.state, p.area, p.address, p.phone) is distinct from
     ('Nigeria', 'Rivers', 'Obio/Akpor', '1 Made Up Road, Rumuola', '08000000000') then
    raise exception 'FAIL 2: the address was saved wrong: %', p;
  end if;
end $$;
\echo 'PASS 2: the setup saves the whole address'


-- ===== 3. The admin changes it; an empty country is refused ==================
do $$
declare n int;
begin
  update public.places set address = '2 Made Up Road', country = 'Ghana';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL 3: the admin changed % places', n; end if;
  begin
    update public.places set country = ' ';
    raise exception 'FAIL 3: an empty country was saved';
  exception when check_violation then null;
  end;
end $$;
reset role;
\echo 'PASS 3: the admin changes the address'


-- ===== 4. Without an address: still opened, in Nigeria =======================
select pg_temp.be('00000000-0000-0000-0000-000000000602');
set local role authenticated;
do $$
declare n int;
begin
  if public.finish_setup('Made Up Two', 'No Address', 'pharmacy', null, null, '  ') <> 'done' then
    raise exception 'FAIL 4: the place was not opened';
  end if;
  if (select country from public.places) <> 'Nigeria' or (select address from public.places) is not null then
    raise exception 'FAIL 4: the empty answers were saved wrong';
  end if;
  -- Another place's address is neither seen nor changed.
  update public.places set address = 'Taken over' where name = 'Address Pharmacy';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 4: another place was changed'; end if;
end $$;
reset role;
\echo 'PASS 4: no address still opens a place, and other places are out of reach'


-- ===== 5. A colleague who is not the admin cannot change it ==================
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000603', 'six3@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role)
select '00000000-0000-0000-0000-000000000603', id, 'Made Up Three', 'six3@test.pharmacy', 'sales'
from public.places where name = 'Address Pharmacy';
select pg_temp.be('00000000-0000-0000-0000-000000000603');
set local role authenticated;
do $$
declare n int;
begin
  if (select address from public.places) <> '2 Made Up Road' then
    raise exception 'FAIL 5: a colleague cannot read the address for a receipt';
  end if;
  update public.places set country = 'Ghana', address = 'Wrong';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 5: a colleague changed the address'; end if;
end $$;
reset role;
\echo 'PASS 5: a colleague reads the address and cannot change it'

rollback;
