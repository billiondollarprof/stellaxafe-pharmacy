# CLAUDE.md

The rules for amaraMED (amaramed.stellaxafe.com), built by
StellaXafe Technologies Limited for Anthony.

**The rules of the Rhema app apply here too, word for word:**
`billiondollarprof/rhema`, file `CLAUDE.md` (how to talk to Anthony, he is in
charge, one task at a time, ask before SQL that writes, nothing is done until
it has been used, screenshots at phone and desktop widths, no em dashes, the
Humanizer on every line a person reads). Where that file says hospital,
patient or ward, read pharmacy, customer or shop. These lines only add what is
particular to the pharmacy. `AGENTS.md`, `GEMINI.md` and
`.github/copilot-instructions.md` only point here.

The testing copy is at amaramed-testing.stellaxafe.com.

## 1. Start of a session

1. Read `CURRENT.md`: what Anthony asked for, what is decided, what is next.
2. Read `docs/PLAN.md`: what is being built, in which order.
3. Requests are recorded in the Rhema repo (`CURRENT.md` and
   `docs/REQUESTS.md`, numbers 286, 287, 295, 297, 303, 341, 357), because Anthony
   works in one chat there. Keep this repo's `CURRENT.md` and `SESSIONS.md`
   current too.

## 2. What is different from Rhema

- **Many places, one database.** Every row carries `place_id`, and
  every RLS policy (a database rule that decides who can see which rows)
  compares it with `private.my_place()`. A test proves pharmacy B can
  never see, invite or change anything of pharmacy A. Every new table gets
  the same test.
- **Five kinds of place** (request 357, 2026-12-22): pharmacy shop, pharmacy
  in a clinic, laboratory, laboratory in a clinic, hospital. What a place is
  decides what it can ever use, and it never changes from inside the app.
  The database holds the lock (`private.kind_has`); the menu only follows it
  (`web/lib/setup/kinds.ts`, a test keeps the two the same). **Every new
  table and function asks `private.place_has('<part>')`.** A kind can be
  opened only once it is in `private.kind_is_open`: add it when it is built.
- **Roles:** admin, pharmacist, sales, store keeper. Whoever sets a place up
  is its admin, there can be several, and one always stays. **Admin access is
  separate from the role** (`staff.can_admin`): a person is their role first
  ("Pharmacist, with admin access"), and "Admin" only when they have no other
  role. Any admin can remove anybody, or themselves, with their own PIN. Ask
  `private.is_admin()`, never `role = 'admin'`. A role is allowed only where
  its part exists (`private.role_fits_place`).
- **A place is opened with a setup code** that StellaXafe makes
  (`private.make_setup_code`, service role). Nobody registers on their own.
  The first screen asks for the code alone. It is used once: it dies the
  moment the person signs in with their email code, and the unfinished setup
  then belongs to that email, on any phone, with no time limit. 3 wrong codes:
  wait 30 minutes. It is shown once: only a scrambled copy is kept.
  Give a code to Anthony in the chat only, never in a file.
- **The Worker's secret** `APP_SERVER_SECRET` must be the same in Cloudflare
  and in Supabase's vault (`app_server_secret`). Without it no code works.
- **Customer details are kept by default**, and the admin can switch it
  off (decided 2026-12-08, request 304).
- **Made up data only** in tests, screenshots and the demo pharmacy.
- **Paid services are noted, not bought** (plan part 6, request 295).

## 3. Checks

`npm run verify` before every push. `scripts/db-test.sh` runs every
migration, test, undo and redo on the local database; `scripts/mutate.sh`
breaks the migration on purpose and every break must be caught.

## 4. Branches

Work on the feature branch, push it to `testing`, then `main` once every
check is green. Merge `main` back into `testing` after. Nothing deploys yet:
the Supabase projects and the Cloudflare key come from Anthony later
(plan part 8).
