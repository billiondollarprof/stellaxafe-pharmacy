-- =============================================================================
-- 20261229155500_big_medicine_lines.down.sql: empties the big list of the
-- register's lines. The starter lines, which are in our own spelling, stay.
-- No pharmacy's own list is touched.
-- =============================================================================

delete from private.medicine_catalogue c
where not exists (
  select 1 from private.starter_medicines s
  where lower(trim(s.name)) = lower(trim(c.name))
    and lower(trim(coalesce(s.strength, ''))) = lower(trim(coalesce(c.strength, '')))
);
