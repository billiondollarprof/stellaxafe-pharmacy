-- =============================================================================
-- 20261230060000_store_owner_role.down.sql: Postgres cannot take one value out
-- of a list. After 20261230060100 is undone, nobody holds the role and nothing
-- uses the word, so it is left there and does nothing.
-- =============================================================================

select 1;
