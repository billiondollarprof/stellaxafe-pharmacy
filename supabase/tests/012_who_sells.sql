-- =============================================================================
-- 012_who_sells.sql: tests for who sells, who changes stock and prices, and
-- who gives a role (request 387).
--
-- What this proves: every role is tried at selling, receiving, counting and
-- pricing, with and without a store owner in the place, and with admin access
-- beside it; nobody changes their own role unless alone or the switch is on;
-- only a store owner touches a store owner.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (991, 'Test Pharmacy A', 'pharmacy'), (992, 'Test Pharmacy B', 'pharmacy');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000009' || who)::uuid, who || '-9@test.pharmacy'
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1']) as who;
insert into public.staff (id, place_id, full_name, email, role, can_admin, is_active)
select ('00000000-0000-0000-0000-0000000009' || p.who)::uuid, p.place, 'Person ' || p.who,
       p.who || '-9@test.pharmacy', p.role::public.staff_role, p.admin, p.active
from (values
  ('a1', 991, 'pharmacist', false, true), ('a2', 991, 'sales', false, true),
  ('a3', 991, 'store_keeper', false, true), ('a4', 991, 'admin', true, true),
  ('a5', 991, 'sales', true, true),
  -- The store owner, not there yet.
  ('a6', 991, 'owner', false, false), ('b1', 992, 'admin', true, true)
) as p (who, place, role, admin, active);
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source, price_unit)
overriding system value values
  (99101, 991, 'Zz Amoxicillin', '500 mg', 'capsule', 'medicine', 'standard', 'pharmacy', 60);
insert into public.stock_batches (place_id, medicine_id, expires_on, received, remaining)
values (991, 99101, '2035-06-30', 1000, 1000);

create function pg_temp.am(who text) returns void language sql as
$$ select set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000009%s"}', who), true) $$;
create sequence pg_temp.next;
grant usage on sequence pg_temp.next to authenticated;

-- Tries one thing. True: it was done. False: refused.
create function pg_temp.may(what text) returns boolean language plpgsql as $$
declare
  n integer := nextval('pg_temp.next');
  held integer;
begin
  if what = 'sell' then
    perform public.make_sale(gen_random_uuid(), 'cash', '[{"medicine_id":99101,"sold_as":"unit","count":1,"price":60,
      "take":[{"expires_on":"2035-06-30","units":1}]}]');
  elsif what = 'receive' then
    perform public.stock_in(99101, jsonb_build_array(jsonb_build_object('expires_on', '2036-01-31', 'count', n)));
  elsif what = 'count' then
    -- One fewer, so only the record of changes is written.
    select sum(remaining) into held from public.stock_batches where medicine_id = 99101 and expires_on = '2035-06-30';
    perform public.set_stock(99101, jsonb_build_array(jsonb_build_object(
      'expires_on', '2035-06-30', 'was', held, 'now_is', held - 1)), 'Counted the shelf');
  else
    perform public.set_prices(99101, null, n, null);
  end if;
  return true;
exception when insufficient_privilege then return false;
end $$;
create function pg_temp.expect(who text, sells boolean, stocks boolean, prices boolean) returns void language plpgsql as $$
declare rights jsonb;
begin
  perform pg_temp.am(who);
  if (pg_temp.may('sell'), pg_temp.may('receive'), pg_temp.may('count'), pg_temp.may('price'))
     is distinct from (sells, stocks, stocks, prices) then
    raise exception 'FAIL: % does not have the right rights', who;
  end if;
  rights := public.my_rights();
  if ((rights ->> 'sell')::boolean, (rights ->> 'restock')::boolean) is distinct from (sells, stocks) then
    raise exception 'FAIL: the screen is told something else for %', who;
  end if;
end $$;


-- ===== 1. No store owner: the pharmacist does both =====
set local role authenticated;
do $$
begin
  perform pg_temp.expect('a1', true, true, true);
  perform pg_temp.expect('a2', true, false, false);
  perform pg_temp.expect('a4', false, true, true);
  -- The store keeper fills an empty price, and never changes one.
  perform pg_temp.expect('a3', false, true, false);
  -- Sales with admin access: still only sells.
  perform pg_temp.expect('a5', true, false, false);
end $$;
\echo 'PASS 1: without a store owner, only the pharmacist sells and restocks'


-- ===== 2. With a store owner, only they do both =====
reset role;
select set_config('request.jwt.claims', '', true);
update public.staff set is_active = true where id = '00000000-0000-0000-0000-0000000009a6';
set local role authenticated;
do $$
begin
  perform pg_temp.expect('a6', true, true, true);
  perform pg_temp.expect('a1', true, false, false);
  perform pg_temp.expect('a2', true, false, false);
  perform pg_temp.expect('a3', false, true, false);
  perform pg_temp.expect('a4', false, true, true);
  if not (select can_admin from public.staff where id = '00000000-0000-0000-0000-0000000009a6') then
    raise exception 'FAIL 2: the store owner has no admin access';
  end if;
end $$;
\echo 'PASS 2: with a store owner, the pharmacist only sells'


-- ===== 3. Admin access: stock for the pharmacist, never for sales =====
reset role;
select set_config('request.jwt.claims', '', true);
update public.staff set can_admin = true where id = '00000000-0000-0000-0000-0000000009a1';
set local role authenticated;
select pg_temp.expect('a1', true, true, true);
select pg_temp.expect('a5', true, false, false);
\echo 'PASS 3: a pharmacist with admin access restocks, sales with admin access does not'


-- ===== 4. Nobody changes their own role, or touches the store owner =====
do $$
declare done integer;
begin
  perform pg_temp.am('a4');
  begin
    update public.staff set role = 'sales', can_admin = true where id = auth.uid();
    raise exception 'FAIL 4: an admin changed their own role';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.staff set role = 'sales' where id = '00000000-0000-0000-0000-0000000009a6';
    raise exception 'FAIL 4: an admin changed the store owner';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.staff set role = 'owner' where id = '00000000-0000-0000-0000-0000000009a2';
    raise exception 'FAIL 4: an admin made a second store owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.invite_staff('new-9@test.pharmacy', 'New Owner', 'owner', false);
    raise exception 'FAIL 4: an admin invited a second store owner';
  exception when insufficient_privilege then null;
  end;
  -- A name, and other people's roles, as before.
  update public.staff set full_name = 'Person six' where id = '00000000-0000-0000-0000-0000000009a6';
  get diagnostics done = row_count;
  if done <> 1 then raise exception 'FAIL 4: the admin cannot put a name right'; end if;
  update public.staff set role = 'sales' where id = '00000000-0000-0000-0000-0000000009a3';
  if (public.my_rights() ->> 'make_owner')::boolean or (public.my_rights() ->> 'change_own_role')::boolean then
    raise exception 'FAIL 4: the admin is offered what is refused';
  end if;
  -- The store owner may.
  perform pg_temp.am('a6');
  if private.invite_staff('new-9@test.pharmacy', 'New Owner', 'owner', false) <> 'invited' then
    raise exception 'FAIL 4: the store owner cannot invite another';
  end if;
  update public.staff set role = 'owner' where id = '00000000-0000-0000-0000-0000000009a3';
  update public.staff set role = 'store_keeper' where id = '00000000-0000-0000-0000-0000000009a3';
  begin
    update public.staff set role = 'pharmacist', can_admin = true where id = auth.uid();
    raise exception 'FAIL 4: the store owner changed their own role';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  perform pg_temp.am('a4');
  begin
    update public.staff set is_active = false, revoked_at = now() where id = '00000000-0000-0000-0000-0000000009a6';
    raise exception 'FAIL 4: an admin removed the store owner';
  exception when insufficient_privilege then null;
  end;
end $$;
\echo 'PASS 4: nobody changes their own role, and only the store owner touches one'


-- ===== 5. Alone in the place, and the first store owner =====
set local role authenticated;
do $$
begin
  perform pg_temp.am('b1');
  if not (public.my_rights() ->> 'change_own_role')::boolean then
    raise exception 'FAIL 5: the person who opened the place cannot say what they are';
  end if;
  update public.staff set role = 'pharmacist', can_admin = true where id = auth.uid();
  if private.invite_staff('own-9@test.pharmacy', 'First Owner', 'owner', false) <> 'invited' then
    raise exception 'FAIL 5: the first store owner cannot be invited';
  end if;
end $$;
\echo 'PASS 5: whoever opens the place says what they are, and invites the owner'


-- ===== 6. The switch, for testing only =====
do $$
begin
  perform pg_temp.am('a4');
  begin
    insert into private.switches values ('change_own_role', true);
    raise exception 'FAIL 6: an admin turned the switch on';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into private.switches values ('change_own_role', true);
set local role authenticated;
do $$
begin
  perform pg_temp.am('a4');
  update public.staff set role = 'owner' where id = auth.uid();
  update public.staff set role = 'sales', can_admin = true where id = auth.uid();
  perform pg_temp.expect('a4', true, false, false);
end $$;
\echo 'PASS 6: the switch lets somebody change their own role, and nobody turns it on from the app'


-- ===== 7. Removed, then invited back in another role =====
reset role;
delete from private.switches;
select set_config('request.jwt.claims', '', true);
update public.staff set is_active = false, revoked_at = now() where id = '00000000-0000-0000-0000-0000000009a2';
insert into public.staff_invites (place_id, email, full_name, role) values (991, 'a2-9@test.pharmacy', 'Person a2', 'store_keeper');
select pg_temp.am('a2');
set local role authenticated;
do $$
begin
  if not public.accept_my_invite() then raise exception 'FAIL 7: the invitation did not work'; end if;
  if (select role::text from public.staff where id = auth.uid()) <> 'store_keeper' then
    raise exception 'FAIL 7: they came back in the old role';
  end if;
end $$;
\echo 'PASS 7: somebody invited back gets the role of the invitation'


-- ===== 8. Signed out =====
reset role;
set local role anon;
do $$
begin
  perform public.my_rights();
  raise exception 'FAIL 8: a signed out person asked';
exception when insufficient_privilege then null;
end $$;
\echo 'PASS 8: signed out people are refused'
reset role;
rollback;
