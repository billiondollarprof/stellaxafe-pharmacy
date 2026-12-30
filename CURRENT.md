# CURRENT.md

Where amaraMED is now. Anthony's requests are recorded in the Rhema
repo (286, 287, 295, 297, 303); this file keeps the pharmacy's own state.

## Waiting on Anthony

1. **Setting up online** (started 2026-12-28). Both Supabase projects exist
   (Ireland, their IDs are in `ops/sites.json`). `SUPABASE_ACCESS_TOKEN` is in
   GitHub. The SQL went onto amaraMED Testing on 2026-12-28; live is empty.
   The RLS fix for the starter medicine list went on the same day, with his yes:
   5 migrations, RLS on all 11 tables, no security warning.
   amaraMED Testing went online on 2026-12-29 (00:05 WAT) at
   pharmacy-testing.stellaxafe.com. Checked in a browser: sign in and setup
   open at phone and desktop widths, and a wrong setup code is refused with 2
   tries left, so the Worker and the database trust each other.
   The deploy's last step was red: Cloudflare turned GitHub's computers away
   (403). Fixed 2026-12-29 and green on the real site:
   `scripts/check-real-address.sh` lets in the one computer running the check,
   checks, then closes the door. The Cloudflare key has Firewall Services Edit
   for it. The demos still have the old red.
   Sign in emails go through Resend since 2026-12-29: a 6 digit code, 10
   minutes, from no-reply@stellaxafe.com, on testing (By hand job
   `email-code`; run it for live too). One key, GitHub secret
   `RESEND_API_KEY`. amaraMED gets its own domain by the first client.
   With his yes, 2026-12-29: Supabase's sign in settings on testing now hold the
   site's address, and one setup code was made for him (given in the chat,
   never written here). The By hand job (`.github/workflows/by-hand.yml`) does
   both. Next: he opens his place with it.
   His first try failed (2026-12-29): each emailed link was opened twice, and
   a link works once. Copying it, or Safari loading it early, used it up, and
   the page did not say so. Now it says so, and carries on if the first
   opening worked. `scripts/sign-in-trouble.sh` (By hand job) reads the log.
   The code worked for him the same day: he reached "You and your place".
   New addresses, his request (2026-12-29): amaramed.stellaxafe.com for live
   and amaramed-testing.stellaxafe.com for testing. pharmacy-testing still
   opens testing until he says to close it.
   Then: moving pictures behind the sign in page, as in Rhema but different
   ones (his request, 2026-12-29).
   The Cloudflare key, like the Supabase one, expires on 27 January 2027.
   His decision, 2026-12-28: the Supabase key is a wide one while we build, and is
   changed for a narrow one when the platform is finished.
   It expires about 2027-01-27: if a job fails on Supabase access after that,
   this is why. Tell him, and give him the steps for a limited key.
   He approved both SQL files (dropping `start_place` included), and GitHub
   making `app_server_secret` in the vault of both databases.
2. Photos for the sign in screen, if wanted. Until then it is plain blue.

3. **The repository is public** (seen 2026-12-28; it was private before).
   GitHub's checks run again since then. No key, token or real setup code is in
   its history (searched the same day). He has been told.

4. **The big medicine list** (request 374, 2026-12-29): two migrations,
   `..._big_medicine_list` and `..._big_medicine_lines`, on the feature branch
   only. On the testing database since 2026-12-29. A small orange "Prescription
   only" shows under such a medicine (his yes, 2026-12-29), a reminder that
   never stops a sale. Only the
   strictly controlled medicines carry it (tramadol, codeine, diazepam and
   their family); anything less certain is left alone, his word.
5. **Home and bars by role** (request 375, 2026-12-29): on testing. Which
   button goes where is in `web/components/shell/buttons.ts`. When a part is
   built, set its `ready` and it joins the bar or the menu by itself.

6. **Receive stock by expiry date** (request 374, 2026-12-29, his words in
   Rhema's `docs/REQUESTS.md`). Search, tap, expiry date and number, a window
   to check it, Confirm. Two dates are two lines. Stock shows what is in the
   store and what is close to expiry; Home alerts. "Not checked" and its
   Confirm are gone. **On testing since 2026-12-29, SQL
   included, with his yes; no new security warning.** Next
   after it: counting (put a wrong number right, take expired stock off),
   then selling: the nearest date is picked first, and the seller may change it.

## Decided

- **A barcode is only a number** (request 386, 2026-12-30). It stays the same
  from one batch to the next, and changes with the pack size, the brand or the
  maker (GS1 rules, section 2.2). One medicine may hold many barcodes. A new one is asked about once
  in Receive stock: tap the medicine, or add it when it is on no list.
- **Speaking on an iPhone** (request 386): British English, a short silence
  ends it, 8 seconds of nothing says so, and a box for the keyboard's own
  microphone is always in the window. Not yet proved on a real iPhone.
- **Who sells** (request 385): Admin, pharmacist and sales sell. The store
  keeper receives, counts and corrects, and does not sell. In a hospital
  (step 3), anybody working in the pharmacy dispenses what the doctor sent.
- **The seller chooses the expiry date** (request 384, Anthony, 2026-12-29):
  the nearest is shown first and already ticked, every other good date is
  listed with what is left of it, and one tap changes it. An expired date
  cannot be sold. GoFrugal shows the list of batches at the till and strikes
  out the expired ones; QuickBooks lets the seller pick the lot.
- **Prices** (request 374): for a pack, a card and a single, entered once when
  stock is received, changed later only by the admin or the pharmacist.
- **Scan and Speak** (request 305, built 2026-12-29) are beside the search on
  Medicines, Stock and Receive stock: `web/components/find/FindBar.tsx`, the
  same one for selling. The barcode reader is `zxing-wasm` (free, MIT), brought
  down only at the first scan, because an iPhone's browser has none. Speaking
  uses the phone's own listening; the voice goes to the phone's maker, so it is
  only for medicine names. A new barcode is kept at Confirm in Receive stock.
  One name is spoken at a time, because each needs its expiry date and number.
  Check: `node scripts/find-audit.cjs`. No SQL was needed.
- **A barcode put on the wrong medicine** is taken off in Medicines, Change, by
  the admin or the pharmacist (2026-12-30).
- **Who sells, who receives stock** (request 387, 2026-12-30): the store owner
  does both; the pharmacist sells, and receives stock with admin access or when
  there is no store owner; sales only sell; the admin and the store keeper
  never sell. Prices follow stock. The live database must never get the
  `change_own_role` switch.
- **Selling** (requests 374 and 384, built 2026-12-30): `web/app/sell/`,
  `web/lib/sell/`. A sale is kept on the device until it is paid. When no answer
  comes back, exactly what was sent is sent again with the same key, so it is
  never sold twice and can always be finished. The receipt prints or goes out
  through the phone's own share list. Check: `node scripts/sell-audit.cjs`.
- **A supply may have no expiry date** (request 383): the tick "It has no expiry
  date" in Receive stock. A medicine always has one. Nobody types a made up date.
- **The logo has two colours** (2026-12-29, request 381): the blue one on a white
  place, the white one on a blue place. `<Logo on="white">` says what it sits on.

- **A number in the store never changes without a record** (2026-12-29, request
  374). Counting, correcting and taking expired stock off all go through
  `set_stock`: what it was, what it is now, why, who, when. Found more is its own
  line marked "count", so deliveries stay true. Only the admin, the pharmacist
  and the store keeper. `web/app/stock/count/`, `web/lib/stock/count-shelf.ts`.

- **Receive stock** (2026-12-29, request 380) is the name, not "Stock in". A
  delivery is counted as it came: packs, cards, the unit or cartons
  (`web/lib/stock/count-in.ts`). A size nobody has entered is asked once, then
  remembered (`remember_sizes`); the store keeper fills an empty one, only the
  admin and the pharmacist change one. Everything is kept in the smallest unit.

- **Back goes one step** (2026-12-29, request 380). A form or one medicine is a
  step, kept in the address (`web/lib/nav/back.ts`). A tab is not. Boxes to type
  in are 16px on phones, or an iPhone zooms in. `node scripts/phone-use-audit.cjs`.

- **A wide screen gets more side by side, not wider things** (2026-12-29,
  request 379). The rules are in `docs/rules/LAYOUT.md`, numbers 10 and 11, and
  `node scripts/align-audit.cjs` measures them. The app grows on big screens
  (`web/app/grow.css`), as Rhema does.

- **The tagline is "One system. Every department."** (2026-12-29), in place
  of "Stock, orders and sales". On the lock screen the red line sits halfway
  between it and the name: `scripts/lock-spacing-audit.cjs` measures it.

- **The bar always has 4 or 5 buttons**, and the admin's button says Admin,
  not Staff (2026-12-29). A part not built yet stays in the bar and says
  "opens here soon". A laboratory's bar gets its buttons when it is built.

- 2026-12-29 (request 374): returns up to 24 hours, by the seller or the
  admin, and a place may choose shorter. The customer's screen has its own
  address. Finding the medicines is our job, not the shop's (plan part 4).

- 2026-12-22 (request 357, AmaraMed): one app; what a place is, chosen at setup,
  decides what it can ever use. Order: 1 setup, 2 pharmacy shop, 3 pharmacy
  in a clinic, 4 laboratory, 5 full hospital. Nobody registers on their own:
  a setup code from StellaXafe, used once (no 24 hours, 2026-12-22 later). Whoever
  sets up is the admin and can remove the StellaXafe person. "Owner" is now
  called "admin" everywhere.
- 2026-12-22, later (request 357): the setup code alone first, then the email,
  its code, then the name and the place. 3 wrong codes wait 30 minutes. An
  unfinished setup carries on from any phone. Any admin removes anybody or
  themselves, with a PIN. A person is their role first, with admin access
  beside it. The name is written amaraMED.
- 2026-12-08: prescriptions from doctors come after walk in sales (plan
  part 4b). Search, scan and voice find a medicine everywhere (plan part 4).
- 2026-12-08: customer details are kept by default (they come with a
  prescription); the owner can switch it off (request 304).
- 2026-12-08: four roles: owner, pharmacist, sales and store keeper. The
  store keeper receives deliveries and stock in, counts the shelves, and
  never sells.

## Done (on the repo, not deployed)

- **Request 357 step 1, his changes** (2026-12-28): everything in the "later"
  decision above is built. 17 of 17 deliberate breaks caught. Walked for real
  by `scripts/e2e-signin.sh` (all 26 steps), with made up answers by
  `scripts/screens/setup.cjs`. The logo is option A (2026-12-29), drawn by `scripts/brand-icons.cjs`; the sign in pictures are his own.
- **The place, in 4 small steps** (Anthony, 2026-12-29: "a floating wizard"):
  `web/components/setup/PlaceWizard.tsx`, checked by `scripts/screens/setup.cjs`.
  It also asks for the local government, street and business phone, and the
  Staff screen's "Our place" tab changes them (SQL approved 2026-12-29,
  `20261229131821_place_address.sql`). Nigeria only, his decision that day.
- **Request 357 step 1, setting up a place** (2026-12-22): the setup page
  (`/setup/`, from "I have a setup code" under sign in), the codes, the five
  kinds and their locks in the database. 11 new database tests, 15 of 15
  deliberate breaks caught. Only the pharmacy shop can be opened today; the
  other four show "Soon". Walked with made up answers by
  `scripts/screens/setup.cjs`, and for real by `scripts/e2e-signin.sh` on a
  local Supabase (all 24 steps passed, 2026-12-22).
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

Request 388 is on testing with its SQL and 676 made up sales (2026-12-30).
Request 389, first half, is on testing: the customer's screen as a second
window of the same computer (`web/lib/screen/beside.ts`), instant, no internet.

**Now: selling with no internet** (request 389, approved). The device keeps the
app, the store's list and each sale until it is sent. Two offline tills that
sell the last pack: both sales stay, and it shows as short, to be checked. Its
SQL needs his yes before it goes to `testing`.

After it: returns, and closing the day per seller. "Waiting to dispense" goes
under the charts with the hospital pharmacy.
Later: from January 2027 NAFDAC wants a square code on packs with the batch and
the expiry date in it. The scan could then fill in the expiry date by itself.
Offer it; do not start it.

## Not done yet in this repo

- The live database job has never run for real.
- `ops/supabase_check.py` still checks the Rhema projects. It needs amaraMED's
  before it joins the database jobs.
- stellaxafe.com and mail.stellaxafe.com are both verified in Resend (checked
  2026-12-29). amaraMED's own Resend key was added on 2026-12-29.
