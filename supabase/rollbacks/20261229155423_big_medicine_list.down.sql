-- =============================================================================
-- 20261229155423_big_medicine_list.down.sql: takes back the big medicine list.
--
-- Loses: the shared list, and the ingredient written on each pharmacy's line.
-- Keeps: every line a pharmacy put on its own list.
-- =============================================================================

drop function public.add_from_catalogue(bigint);
drop function public.search_catalogue(text, text);
drop function private.add_from_catalogue(bigint);
drop function private.search_catalogue(text, text);
alter table public.medicines drop column ingredient;
drop table private.medicine_catalogue;
