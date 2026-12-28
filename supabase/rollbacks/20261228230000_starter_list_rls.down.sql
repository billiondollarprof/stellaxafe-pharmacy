-- Undo for 20261228230000_starter_list_rls.sql: RLS off again on the starter list.
alter table private.starter_medicines disable row level security;
