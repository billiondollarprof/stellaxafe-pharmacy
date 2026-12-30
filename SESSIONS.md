# SESSIONS.md

One dated paragraph per working session, newest last.

## 2026-12-08

Request 303: "let's start the pharmacy project immediately". Wrote
`docs/PLAN.md`. Built the foundation from the Rhema app: the database
(pharmacies, staff, invites, PIN, activity log, presence) with every row
scoped to its pharmacy, 13 tests and 17 caught breaks; the web app cut down
to Home and Staff with the pharmacy's roles; the Worker with health, time,
errors and invite email; Rx icons; legal pages rewritten for a pharmacy.
Asked Anthony about roles and customer details.
Then the checks were made the pharmacy's own: the sign in walk through uses
two made up pharmacies, and the screen list, fake data and window check cover
Home for each role, Staff, Invite, Activity, Install and the two documents.
All pass. The chosen role button's background became the app's light blue
tint, because the readability check could not read the mixed colour.

Anthony answered: "Let there be a store keeper". Added store keeper as the
fourth role (database, invite form, Home buttons Stock, Stock in and Orders,
no Sell in the menu), with a database check that was proven to catch a
break. On customer details his words read two ways, so he was asked again.

Built the medicine list (plan step 2, request 286). Database: the medicines
and barcodes tables, 90 starter medicines copied into each new pharmacy, and
add, change, confirm and teach a barcode, each checked in the database. Screen:
Medicines in the menu, search by first letters, a row per name with an arrow
that opens its strengths, the add and change form with quick buttons, and a
"Waiting for your confirm" card for the owner and pharmacist. The browser
walk through now adds a medicine and confirms one, with a refresh after each.

Request 306: "Why only 90?" The starter list now holds every line of the
Rhema app's medicine list (653, the same spelling kept once) plus common
Nigerian pharmacy medicines, brands and supplies: 1,278 lines, 1,059
medicines and 219 supplies. Each line is marked medicine or supply; the
Medicines screen has two tabs, kept in the address. The unit list gained
pack, box, roll, pair, set, strip and kit. The list is its own migration
(20261208130000_starter_list.sql); the medicines migration was changed in
place, because no database outside this computer and CI has run it yet.

2026-12-22, request 357 step 1. Anthony approved one app with five kinds of
place. The tables were renamed first (pharmacies to places, pharmacy_id to
place_id, owner to admin), in place, because no database outside this computer
and CI has run them. Then the setup codes, the locks and the setup page.
Faults the tests found in the new work, all fixed: a name clash in the code
check; the activity log refusing the first line of a new place; the setup page
reloading 2.5 seconds after it opened and wiping what was typed (AppFreshness
did not know the page, now a test covers every page); Sell and Stock still on
a laboratory's Home. A person removed from one place can open another, so
the StellaXafe person can set up place after place with one email.
The run on a real Supabase found the worst one: past_staff links staff to
places a second time, so Supabase refused "place:places(...)" and nobody could
have signed in. The link is now named. GitHub refused to start the checks
(payment), so all three CI jobs were run on this computer. vite was updated
for a critical warning published that day.

2026-12-28, request 357 step 1, his changes. The setup page now asks for the
code alone, then the email, the email code, and the name with the place. The
Worker has two routes (`/api/setup/code` looks, `/api/setup/open` ties the code
to the email); the code is redeemed when that person signs in. Admin access
became a tick of its own, on the invite form and on Staff, and "Remove myself"
is a window with the PIN. The name is amaraMED on every screen and email. The
two migrations were changed in place again, for the same reason as before.
Found on the way: `mock.cjs` had answered the signed in person's row wrongly
since the link to places was named on 22 December, so every signed in screen
check fell back to sign in; fixed. The click check can now run in 4 shares
side by side (`PART=1/4`).

## 2026-12-30: selling

The selling SQL went onto the testing database with his yes. Built on it: Sell
(find, scan or speak, pack or card or single, the expiry dates with the nearest
ticked, the total, cash or transfer or POS), the receipt, Sales history, prices
in Receive stock and in Medicines, and taking a wrong barcode off. Found on the
way: two icons did not exist and drew nothing, so no check saw them (the audit
now looks for the tick); and a sale whose answer was lost could not be finished
once the stock was gone, so what was sent is now kept and sent again as it was.

Request 387, the same day: the store owner. Who sells and who receives stock
is now a rule on the tables (`20261230060100_who_sells.sql`), and the screens
ask the database (`my_rights`, `web/lib/auth/rights.ts`) in place of guessing
from the role. A pharmacist receives stock with admin access, or when the
place has no store owner. Nobody changes their own role, except somebody
alone in a place, or on testing, where a switch is on. Setup asks what the
person is there. 10 sample medicines: By hand job `testing-samples`.

Request 388, the same day: the charts, and the customer's screen. Home shows
sales for a week, a month, a year or 5 years, what sells most, and the last 3
sales. A seller sees their own; who manages medicines sees everybody's. The
customer's screen is `/screen/`, with nobody signed in: it makes its own secret
key and shows 6 letters and numbers, which the seller types on Sell once. The
sale goes through the database (`show_on_screen`); the live signal only says
"look again". `look_at_screen` is the third door open to somebody not signed
in, named in test 001 on purpose. `scripts/customer-screen-audit.cjs` runs a
till and a screen side by side.

Request 389, the same day: he saw that a shop's customer screen is instant with
no internet, because it is a second window of the same computer on a cable. The
code way needs the internet, so it stays only for a separate tablet. The two
windows talk through a BroadcastChannel. The customer's screen no longer starts
the sign in state: a second window could have locked the seller.
