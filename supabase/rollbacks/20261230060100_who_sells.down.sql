-- =============================================================================
-- 20261230060100_who_sells.down.sql: takes the rule away again.
--
-- Changes: a store owner, and an invitation for one, becomes admin.
-- =============================================================================

drop function public.my_rights();
drop function private.my_rights();
drop trigger staff_invites_guard_roles on public.staff_invites;
drop trigger staff_guard_roles on public.staff;
drop trigger price_changes_only_restockers on public.price_changes;
drop trigger stock_changes_only_restockers on public.stock_changes;
drop trigger stock_batches_only_restockers on public.stock_batches;
drop trigger sales_only_sellers on public.sales;
drop function private.guard_roles();
drop function private.only_restockers();
drop function private.only_sellers();
drop function private.can_change_own_role();
drop table private.switches;
drop function private.can_restock();
drop function private.can_sell();
drop function private.has_owner(bigint);
drop function private.my_role();

update public.staff set role = 'admin' where role = 'owner';
update public.staff_invites set role = 'admin' where role = 'owner';
update public.past_staff set role = 'admin' where role = 'owner';

create or replace function private.admin_follows_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.can_admin := new.role = 'admin' or coalesce(new.can_admin, false);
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
      and (s.role = any (roles) or (s.can_admin and 'admin' = any (roles)))
  );
$$;
