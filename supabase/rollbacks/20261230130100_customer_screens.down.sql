-- Undo for 20261230130100_customer_screens.sql: every customer's screen is
-- disconnected. No sale is lost.
drop function public.look_at_screen(text);
drop function public.disconnect_screen(bigint);
drop function public.show_on_screen(bigint, jsonb);
drop function public.connect_screen(text);
drop function screen_door.look_at_screen(text);
drop schema screen_door;
drop function private.disconnect_screen(bigint);
drop function private.show_on_screen(bigint, jsonb);
drop function private.connect_screen(text);
drop table public.screens;
revoke execute on function private.can_sell() from authenticated;
drop function private.screen_code(bytea);
