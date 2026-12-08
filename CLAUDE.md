# CLAUDE.md

The rules for StellaXafe Pharmacy (pharmacy.stellaxafe.com), built by
StellaXafe Technologies Limited for Anthony.

**The rules of the Rhema app apply here too, word for word:**
`billiondollarprof/rhema`, file `CLAUDE.md` (how to talk to Anthony, he is in
charge, one task at a time, ask before SQL that writes, nothing is done until
it has been used, screenshots at phone and desktop widths, no em dashes, the
Humanizer on every line a person reads). Where that file says hospital,
patient or ward, read pharmacy, customer or shop. These lines only add what is
particular to the pharmacy. `AGENTS.md`, `GEMINI.md` and
`.github/copilot-instructions.md` only point here.

## 1. Start of a session

1. Read `CURRENT.md`: what Anthony asked for, what is decided, what is next.
2. Read `docs/PLAN.md`: what is being built, in which order.
3. Requests are recorded in the Rhema repo (`CURRENT.md` and
   `docs/REQUESTS.md`, numbers 286, 287, 295, 297, 303), because Anthony
   works in one chat there. Keep this repo's `CURRENT.md` and `SESSIONS.md`
   current too.

## 2. What is different from Rhema

- **Many pharmacies, one database.** Every row carries `pharmacy_id`, and
  every RLS policy (a database rule that decides who can see which rows)
  compares it with `private.my_pharmacy()`. A test proves pharmacy B can
  never see, invite or change anything of pharmacy A. Every new table gets
  the same test.
- **Roles:** owner, pharmacist, sales, store keeper (decided 2026-12-08,
  plan part 3). The owner is the admin.
- **A new pharmacy is started by StellaXafe only**
  (`private.start_pharmacy`, service role). Nobody signs up on their own.
- **Customer details are kept by default**, and the owner can switch it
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
