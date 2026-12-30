-- Undo for 20261230190000_offline_sales.sql. Sales stay, with their own time.
-- What is lost: when a late sale arrived, and the list of what was short.
drop function public.short_checked(bigint);
drop function private.short_checked(bigint);
drop function public.send_late_sale(uuid, text, jsonb, timestamptz);
drop function private.send_late_sale(uuid, text, jsonb, timestamptz);
drop table public.stock_short;
alter table public.sales drop column arrived_at;
revoke execute on function private.can_restock() from authenticated;
