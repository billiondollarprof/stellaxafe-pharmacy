-- =============================================================================
-- 20261229170251_stock_in.down.sql: takes back stock in.
--
-- Loses: every stock line, and each place's choice of when to be told.
-- Keeps: the medicine list.
-- =============================================================================

drop function public.stock_in(bigint, jsonb);
drop function private.stock_in(bigint, jsonb);
revoke update (expiry_alert_days) on public.places from authenticated;
alter table public.places drop column expiry_alert_days;
drop table public.stock_batches;
