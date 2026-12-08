# CURRENT.md

Where StellaXafe Pharmacy is now. Anthony's requests are recorded in the Rhema
repo (286, 287, 295, 297, 303); this file keeps the pharmacy's own state.

## Waiting on Anthony

1. Later: the new Supabase account with a live and a testing project, and a
   Cloudflare key for the StellaXafe account (plan part 8).
2. Photos for the sign in screen, if wanted. Until then it is plain blue.

## Decided

- 2026-12-08: prescriptions from doctors come after walk in sales (plan
  part 4b). Search, scan and voice find a medicine everywhere (plan part 4).
- 2026-12-08: customer details are kept by default (they come with a
  prescription); the owner can switch it off (request 304).
- 2026-12-08: four roles: owner, pharmacist, sales and store keeper. The
  store keeper receives deliveries and stock in, counts the shelves, and
  never sells.

## Done (on the repo, not deployed)

- Step 1 of the plan, the foundation: pharmacies kept apart in the database,
  sign in by email code then a PIN, staff invites by the owner, roles, the
  activity log, presence, offline saving. 13 database tests; 17 of 17
  deliberate breaks caught.
- Checked by use (2026-12-08): the sign in walk through passes on a local
  Supabase. Owner A signs in, invites a pharmacist, the pharmacist joins
  pharmacy A, and owner B sees none of pharmacy A's people. Layout,
  readability, floating windows and every button pass at phone, tablet and
  desktop widths. `npm run verify` is green.

- Step 2 of the plan, the medicine list (request 286): each medicine is a
  row with an arrow that opens its strengths. A new pharmacy starts with 1,278
  lines (523 medicine names and 115 supply names, request 306), marked
  "Not checked" until the owner or pharmacist confirms them. Medicines and
  Supplies are two tabs. Anybody may add a missing one; a line from sales or the
  store keeper waits for the owner or pharmacist to confirm it. Lines are
  switched off, never deleted. Card and pack sizes are quick buttons with
  Other and Not known. 12 database tests; 18 of 18 deliberate breaks caught.
- Checked by use (2026-12-08): on a local Supabase, the owner adds a
  medicine and a supply, refreshes and both are still there, confirms a starter medicine,
  refreshes and it stays confirmed. All screen checks pass.

## Next

Step 2b: finding a medicine by scan (phone camera or plugged in scanner,
a new barcode taught once) and by voice (2 to 3 nearest names, 1 when
clear), request 305. Then step 3, stock batches.

## Not done yet in this repo

- Deploy workflows (testing and live) and the database workflows: they need
  the Supabase projects and the Cloudflare key.
- The email sender for stellaxafe.com in Resend is not confirmed.
