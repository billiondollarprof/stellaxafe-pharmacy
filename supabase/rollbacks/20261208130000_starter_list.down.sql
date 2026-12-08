-- =============================================================================
-- 20261208130000_starter_list.down.sql: empties the starter list. Pharmacies
-- already started keep the lines they were given. Run only on a throwaway or
-- testing database.
-- =============================================================================

delete from private.starter_medicines;
