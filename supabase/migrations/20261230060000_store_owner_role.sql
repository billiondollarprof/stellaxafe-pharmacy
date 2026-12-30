-- =============================================================================
-- 20261230060000_store_owner_role.sql: adds the role "store owner".
--
-- Why: request 387 (Anthony, 2026-12-30): "a store owner can own the store and
-- may not be a pharmacist." On its own in this file, because Postgres lets a
-- new role be used only after the change that adds it is finished.
--
-- Undo: supabase/rollbacks/20261230060000_store_owner_role.down.sql
-- =============================================================================

alter type public.staff_role add value if not exists 'owner' before 'admin';
