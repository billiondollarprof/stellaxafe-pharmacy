-- =============================================================================
-- 20261229222424_selling.down.sql: takes back prices and selling.
--
-- Loses: every price, every sale and the record of prices. What was sold
-- stays off the stock. Barcodes already taken off stay off.
-- =============================================================================

drop function public.forget_barcode(bigint, text);
drop function private.forget_barcode(bigint, text);
drop function public.make_sale(uuid, text, jsonb);
drop function private.make_sale(uuid, text, jsonb);
drop function public.set_prices(bigint, numeric, numeric, numeric);
drop function private.set_prices(bigint, numeric, numeric, numeric);
drop table public.sale_parts;
drop table public.sale_lines;
drop table public.sales;
drop table public.price_changes;
alter table public.medicines drop column price_unit, drop column price_card, drop column price_pack;
