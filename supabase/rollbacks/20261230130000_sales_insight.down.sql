-- Undo for 20261230130000_sales_insight.sql: the charts lose their numbers. No
-- data is lost.
drop function public.sales_insight(text);
drop function private.sales_insight(text);
