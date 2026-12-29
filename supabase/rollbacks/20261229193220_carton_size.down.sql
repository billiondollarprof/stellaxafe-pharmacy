-- =============================================================================
-- 20261229193220_carton_size.down.sql: takes back remembering the sizes.
--
-- Loses: every carton size. Keeps: card sizes, pack sizes and the store.
-- =============================================================================

drop function public.remember_sizes(bigint, integer, integer, integer);
drop function private.remember_sizes(bigint, integer, integer, integer);
alter table public.medicines drop column per_carton;
