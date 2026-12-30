-- =============================================================================
-- 20261230060100_who_sells.sql: nobody both sells and changes the stock,
-- except the one who owns the shop.
--
-- Why: request 387 (Anthony, 2026-12-30): "The only person who can both
-- restock and sell is a pharmacist role... if store owner role is on together
-- with the pharmacist role, then the pharmacist should not be able to both
-- restock and sell."
--
--                      sells   stock and prices   staff
--   Store owner        yes     yes                yes
--   Pharmacist         yes     with admin access, or when the place has no
--                              store owner
--   Sales              yes     no
--   Admin              no      yes                yes
--   Store keeper       no      yes
--   Admin access, beside another role: staff. It adds stock for a pharmacist
--   ("a pharmacist with admin access can restock"), never for sales, and it
--   never adds selling.
--
-- How: the rule sits on the tables themselves, so every way of writing to them
-- meets it, the ones built later too.
--
-- And who gives a role: nobody changes their own, except a person who is alone
-- in the place (the one who just opened it), or on testing, where a switch is
-- on. Only a store owner touches a store owner. The first store owner is made
-- by the admin, for somebody else.
--
-- Never: turn the switch on for the live database.
--
-- Undo: supabase/rollbacks/20261230060100_who_sells.down.sql
-- =============================================================================


-- ===== 1. The store owner has admin access, and every role's screens =====

create or replace function private.admin_follows_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.can_admin := new.role in ('admin', 'owner') or coalesce(new.can_admin, false);
  return new;
end;
$$;

create or replace function private.has_role(roles public.staff_role[])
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
      and (s.role = 'owner' or s.role = any (roles) or (s.can_admin and 'admin' = any (roles)))
  );
$$;


-- ===== 2. The questions the rules ask =====

-- The role of the signed in person. Null when they are not active staff.
create function private.my_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.staff s
  where s.id = (select auth.uid()) and s.place_id = private.my_place();
$$;

-- Does this place have a store owner now?
create function private.has_owner(place bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s where s.place_id = place and s.role = 'owner' and s.is_active
  );
$$;

create function private.can_sell()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.my_role() in ('owner', 'pharmacist', 'sales'), false); $$;

-- Stock and prices.
create function private.can_restock()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.my_role() in ('owner', 'admin', 'store_keeper')
    or (private.my_role() = 'pharmacist'
        and (private.is_admin() or not private.has_owner(private.my_place()))),
    false);
$$;

-- Small switches. A switch that is not in the list is off.
create table private.switches (
  name  text primary key,
  is_on boolean not null default false
);
alter table private.switches enable row level security;
revoke all on private.switches from public, anon, authenticated, service_role;

create function private.can_change_own_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select w.is_on from private.switches w where w.name = 'change_own_role'), false)
    or not exists (
      select 1 from public.staff s
      where s.place_id = private.my_place() and s.is_active and s.id <> (select auth.uid())
    );
$$;


-- ===== 3. The rule on selling, stock and prices =====
-- When nobody is signed in, it is StellaXafe working on the database itself.

create function private.only_sellers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.can_sell() then
    raise exception 'Only the store owner, the pharmacist or sales can sell' using errcode = '42501';
  end if;
  return new;
end;
$$;

create function private.only_restockers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.can_restock() then
    raise exception 'Your role cannot change the stock or a price' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger sales_only_sellers before insert on public.sales
  for each row execute function private.only_sellers();
create trigger stock_batches_only_restockers before insert on public.stock_batches
  for each row execute function private.only_restockers();
create trigger stock_changes_only_restockers before insert on public.stock_changes
  for each row execute function private.only_restockers();
create trigger price_changes_only_restockers before insert on public.price_changes
  for each row execute function private.only_restockers();


-- ===== 4. The rule on who gives a role =====

create function private.guard_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    return new;
  end if;
  if tg_table_name = 'staff_invites' then
    if new.role = 'owner' and private.has_owner(new.place_id)
       and private.my_role() is distinct from 'owner' then
      raise exception 'Only the store owner can add a store owner' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.id = me then
    -- Coming back with an invitation, or opening a new place, is not a change
    -- of one's own role: they are not active staff until it is done.
    if old.is_active and new.role <> old.role and not private.can_change_own_role() then
      raise exception 'You cannot change your own role' using errcode = '42501';
    end if;
    return new;
  end if;
  if private.my_role() is distinct from 'owner' then
    if old.role = 'owner' and (new.role, new.is_active) is distinct from (old.role, old.is_active) then
      raise exception 'Only the store owner can change a store owner' using errcode = '42501';
    end if;
    if new.role = 'owner' and old.role <> 'owner' and private.has_owner(old.place_id) then
      raise exception 'Only the store owner can add a store owner' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger staff_guard_roles before update on public.staff
  for each row execute function private.guard_roles();
create trigger staff_invites_guard_roles before insert on public.staff_invites
  for each row execute function private.guard_roles();


-- ===== 5. What the screens ask: what may I do? =====

create function private.my_rights()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'sell', private.can_sell(),
    'restock', private.can_restock(),
    'change_own_role', private.can_change_own_role(),
    'make_owner', private.my_role() = 'owner'
      or (private.is_admin() and not private.has_owner(private.my_place()))
  )
  where private.my_place() is not null;
$$;
create function public.my_rights()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.my_rights(); $$;


-- ===== 6. Who may use them =====

revoke execute on function private.my_role(), private.has_owner(bigint), private.can_sell(),
  private.can_restock(), private.can_change_own_role(), private.only_sellers(),
  private.only_restockers(), private.guard_roles(), private.my_rights(), public.my_rights()
  from public, anon, authenticated;
grant execute on function private.my_rights(), public.my_rights() to authenticated;
