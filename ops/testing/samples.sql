-- =============================================================================
-- ops/testing/samples.sql: 10 medicines to try Sell with, and the switch that
-- lets somebody with admin access change their own role.
--
-- Why: request 387 (Anthony, 2026-12-30). The numbers and prices are made up.
--
-- Safe to run twice: a medicine that already has stock or a price is left.
--
-- Never: run it on live. scripts/testing-samples.sh only knows testing.
-- =============================================================================

-- ===== 1. The switch =====
insert into private.switches (name, is_on) values ('change_own_role', true)
on conflict (name) do update set is_on = true;

-- ===== 2. The 10 medicines: sizes and prices, then two expiry dates each =====
with samples (name, strength, card, pack, unit_price, card_price, pack_price, near, far) as (values
  ('Paracetamol',                 '500 mg',    10,   100, 20,   150,  1400,  40, 700),
  ('Amoxicillin',                 '500 mg',    10,   100, 80,   700,  6500,  75, 600),
  ('Ibuprofen',                   '400 mg',    10,   100, 40,   350,  3200, 200, 800),
  ('Metronidazole',               '400 mg',    10,   100, 40,   350,  3200, 150, 650),
  ('Artemether and lumefantrine', '80/480 mg', 6,    6,   null, null, 2500, 60,  500),
  ('Ciprofloxacin',               '500 mg',    10,   10,  150,  null, 1400, 120, 720),
  ('Loratadine',                  '10 mg',     10,   100, 60,   500,  4800, 300, 900),
  ('Omeprazole',                  '20 mg',     14,   28,  70,   900,  1700, 90,  640),
  ('Amlodipine',                  '5 mg',      14,   28,  60,   800,  1500, 180, 760),
  ('Paracetamol',                 '120 mg/5 ml syrup', null, null, 1200, null, null, 55, 480)
), changed as (
  update public.medicines m
  set per_card = coalesce(m.per_card, s.card), per_pack = coalesce(m.per_pack, s.pack),
      price_unit = s.unit_price, price_card = s.card_price, price_pack = s.pack_price
  from samples s, public.places p
  where p.id = m.place_id and p.kind = 'pharmacy' and p.is_active and m.is_active
    and m.name = s.name and m.strength = s.strength
    and m.price_unit is null and m.price_card is null and m.price_pack is null
    and not exists (select 1 from public.stock_batches b where b.medicine_id = m.id)
  returning m.id, m.place_id, coalesce(m.per_pack, 12) as pack, s.near, s.far
), stocked as (
  insert into public.stock_batches (place_id, medicine_id, expires_on, received, remaining)
  select c.place_id, c.id, current_date + d.days, c.pack * d.packs, c.pack * d.packs
  from changed c, lateral (values (c.near, 2), (c.far, 5)) as d (days, packs)
  returning medicine_id
)
select count(distinct medicine_id) as medicines_stocked from stocked;
