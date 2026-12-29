-- =============================================================================
-- 009_carton_size.sql: tests for remembering the sizes (request 380).
--
-- What this proves: the store keeper fills an empty size and cannot change one;
-- the admin can change and clear one; sales, another pharmacy, a laboratory
-- and signed out people cannot; a size left empty is left alone; what is in the store stays.
--
-- Runs inside one transaction that is rolled back. Made up people only.
-- =============================================================================

\set ON_ERROR_STOP on
begin;

insert into public.places (id, name, kind) overriding system value values
  (991, 'Test Pharmacy A', 'pharmacy'), (992, 'Test Pharmacy B', 'pharmacy'),
  (993, 'Test Laboratory', 'laboratory');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'admin-a9@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000009a2', 'sales-a9@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000009a3', 'store-a9@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000009b1', 'admin-b9@test.pharmacy'),
  ('00000000-0000-0000-0000-0000000009c1', 'admin-c9@test.pharmacy');
insert into public.staff (id, place_id, full_name, email, role) values
  ('00000000-0000-0000-0000-0000000009a1', 991, 'Admin A', 'admin-a9@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000009a2', 991, 'Sales A', 'sales-a9@test.pharmacy', 'sales'),
  ('00000000-0000-0000-0000-0000000009a3', 991, 'Store A', 'store-a9@test.pharmacy', 'store_keeper'),
  ('00000000-0000-0000-0000-0000000009b1', 992, 'Admin B', 'admin-b9@test.pharmacy', 'admin'),
  ('00000000-0000-0000-0000-0000000009c1', 993, 'Admin C', 'admin-c9@test.pharmacy', 'admin');
insert into public.medicines (id, place_id, name, strength, unit, kind, status, source)
overriding system value values
  (99101, 991, 'Zz Paracetamol', '1 g', 'tablet', 'medicine', 'standard', 'pharmacy');


-- ===== 1. The store keeper fills what is empty, and changes nothing =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a3"}', true);
set local role authenticated;
do $$
begin
  perform public.stock_in(99101, '[{"expires_on":"2030-06-30","count":200}]');
  perform public.remember_sizes(99101, null, 100, 1000);
  if (select (per_card is null, per_pack, per_carton)::text from public.medicines where id = 99101)
     is distinct from '(t,100,1000)' then
    raise exception 'FAIL 1: the empty sizes were not filled';
  end if;
  perform public.remember_sizes(99101, 10, 50, 0);
  if (select (per_card, per_pack, per_carton)::text from public.medicines where id = 99101)
     is distinct from '(10,100,1000)' then
    raise exception 'FAIL 1: the store keeper changed a size that was there';
  end if;
  if (select remaining from public.stock_batches where medicine_id = 99101) <> 200 then
    raise exception 'FAIL 1: a size changed what is in the store';
  end if;
end $$;
\echo 'PASS 1: the store keeper fills an empty size and changes none'


-- ===== 2. The admin changes one, clears one, and leaves the rest =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009a1"}', true);
do $$
begin
  perform public.remember_sizes(99101, null, null, null);
  if (select (per_card, per_pack, per_carton)::text from public.medicines where id = 99101)
     is distinct from '(10,100,1000)' then
    raise exception 'FAIL 2: a size left empty was changed';
  end if;
  perform public.remember_sizes(99101, 0, null, 500);
  if (select (per_card is null, per_pack, per_carton)::text from public.medicines where id = 99101)
     is distinct from '(t,100,500)' then
    raise exception 'FAIL 2: the admin could not change the sizes';
  end if;
  begin
    perform public.remember_sizes(99101, null, null, -5);
    raise exception 'FAIL 2: a wrong size was kept';
  exception when check_violation then null;
  end;
end $$;
\echo 'PASS 2: the admin changes and clears a size'


-- ===== 3. Everybody else is refused =====
do $$
declare
  who text;
begin
  foreach who in array array['a2', 'c1'] loop
    perform set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000009%s"}', who), true);
    begin
      perform public.remember_sizes(99101, 5, 5, 5);
      raise exception 'FAIL 3: % was let in', who;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1"}', true);
  begin
    perform public.remember_sizes(99101, 5, 5, 5);
    raise exception 'FAIL 3: another pharmacy changed a size';
  exception when no_data_found then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.remember_sizes(99101, 5, 5, 5);
    raise exception 'FAIL 3: signed out was let in';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  if (select (per_card is null, per_pack, per_carton)::text from public.medicines where id = 99101)
     is distinct from '(t,100,500)' then
    raise exception 'FAIL 3: a refused person still changed something';
  end if;
end $$;
\echo 'PASS 3: sales, a laboratory, another pharmacy and signed out are refused'

rollback;
