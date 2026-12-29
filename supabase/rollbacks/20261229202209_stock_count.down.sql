-- =============================================================================
-- 20261229202209_stock_count.down.sql: takes back counting and correcting.
--
-- Loses: the record of who changed which number, and which stock lines came
-- from a count. Keeps: what is in the store now.
-- =============================================================================

drop function public.set_stock(bigint, jsonb, text);
drop function private.set_stock(bigint, jsonb, text);
drop table public.stock_changes;
alter table public.stock_batches drop column source;
