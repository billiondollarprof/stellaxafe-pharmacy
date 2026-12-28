-- =============================================================================
-- 20261208100000_foundation.down.sql: undo the foundation.
--
-- Removes everything 20261208100000_foundation.sql made. Throwaway databases
-- only (scripts/db-test.sh); never run on a database that holds real data.
-- =============================================================================

drop trigger if exists pharmacy_only_invited_sign_ups on auth.users;

drop function if exists public.set_my_pin(text);
drop function if exists public.check_my_pin(text);
drop function if exists public.my_pin_state();
drop function if exists public.agree_to_terms(text);
drop function if exists public.invite_staff(text, text, public.staff_role, boolean);
drop function if exists public.send_invite_again(bigint);
drop function if exists public.cancel_invite(bigint, text);
drop function if exists public.accept_my_invite();
drop function if exists public.change_staff_access(uuid, text, text);
drop function if exists public.note_presence(text);
drop function if exists public.mark_offline_save(text, text, timestamptz);

drop table if exists public.activity_log;
drop table if exists public.staff_sessions;
drop table if exists public.staff_invites;
drop table if exists public.staff;
drop table if exists public.places;

drop schema if exists private cascade;
drop type if exists public.staff_role;
