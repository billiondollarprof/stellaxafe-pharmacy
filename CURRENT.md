# CURRENT.md

Where StellaXafe Pharmacy is now. Anthony's requests are recorded in the Rhema
repo (286, 287, 295, 297, 303); this file keeps the pharmacy's own state.

## Waiting on Anthony

1. **Prescriptions from doctors** (request 304): said back to Anthony,
   waiting for his yes and two answers (where a doctor belongs; when to
   build it).
2. Later: the new Supabase account with a live and a testing project, and a
   Cloudflare key for the StellaXafe account (plan part 8).
3. Photos for the sign in screen, if wanted. Until then it is plain blue.

## Decided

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

## Next

Step 2 of the plan: the medicine list with pack sizes and strengths (request
286: each medicine opens its own menu of strengths).

## Not done yet in this repo

- Deploy workflows (testing and live) and the database workflows: they need
  the Supabase projects and the Cloudflare key.
- The email sender for stellaxafe.com in Resend is not confirmed.
