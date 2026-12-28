-- =============================================================================
-- 005_rls_everywhere.sql: no table is left without RLS, today or later.
--
-- What it proves:
--   1. Every table in public and private has RLS on. A new one that forgets it
--      fails here, by name.
--   2. The people who use the app cannot read the starter list directly.
--   3. A new place still gets its medicines from it.
-- =============================================================================
begin;
do $$
declare missed text; made bigint;
begin
  select string_agg(c.oid::regclass::text, ', ') into missed
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if missed is not null then raise exception 'FAIL 1: no RLS on %', missed; end if;

  if has_table_privilege('authenticated', 'private.starter_medicines', 'select')
     or has_table_privilege('anon', 'private.starter_medicines', 'select') then
    raise exception 'FAIL 2: the starter list can be read directly';
  end if;

  made := private.new_place('Made Up Pharmacy', 'pharmacy');
  if (select count(*) from public.medicines where place_id = made)
     <> (select count(*) from private.starter_medicines) then
    raise exception 'FAIL 3: a new place did not get the whole starter list';
  end if;
end $$;
rollback;
