# The plan for amaraMED

Written 2026-12-08 from Anthony's requests 287, 295 and 297 (their full
words are in the Rhema repository, `docs/REQUESTS.md`). Anthony's yes is
needed on the parts marked **ASK** before they are built.

## 1. What it is

- **amaramed.stellaxafe.com**: a pharmacy app many pharmacies use, each
  with its own sign in. Each one pays monthly (his idea: setup up to
  300,000 naira, then 20,000 to 25,000 naira a month).
- A hospital whose pharmacy software is weak can use it beside its own
  system.
- The testing copy is **amaramed-testing.stellaxafe.com**, with its own
  testing database, exactly as Rhema has testing.
- It is built the Rhema way: the same sign in (an email code, then a PIN on
  the device, no passwords), the same database security, the same checks,
  and the same testing-then-live route.

## 2. How each pharmacy is kept apart

- One database holds every pharmacy. Every row carries its pharmacy.
- The database itself refuses to show one pharmacy's rows to another
  pharmacy's staff, through RLS (a database rule that decides who can see
  which rows). The screen is never the only guard.
- Every change is written in the activity log, and the log names the
  record, never a customer.
- Each pharmacy can download its own data, and a backup of one pharmacy
  can be brought back on its own (his words: "bring it back again to
  life").

## 3. People and what they can do

| Role | Can do |
|---|---|
| Store owner | Everything: sells, receives stock, prices, staff, reports and money |
| Admin | Receives stock, prices, staff, reports; never sells |
| Pharmacist | Sells, the medicine list; receives stock too with admin access, or when there is no store owner |
| Sales | Sell, and see what is in stock and its price |
| Store keeper | Receive stock, count the shelves; never sells |

Decided 2026-12-08: "Let there be a store keeper".

## 4. The first version: the demo for the client (287 and 295)

Built in this order. Each step is used, checked and on testing before the
next one starts.

1. **The foundation.** Sign in, the PIN, inviting staff, the pharmacy's
   profile, the activity log, the stop on a double tap, and saving with no
   network (it uploads when the network comes back).
2. **The medicine list.** Each medicine opens its own menu of strengths
   and forms (request 286). Each one has its pack sizes, for example 1
   pack = 10 cards = 100 tablets, so stock can come in by the pack and go
   out by the card or the tablet. A starter list of about 1,300 lines
   (every line of Rhema's list and more), with supplies as their own list,
   in the store once an expiry date and a number are entered (request 374). Pick, never type: "Other" is always there and what is typed is
   saved to the list.
3. **Stock.** Each delivery is kept as a batch with its batch number,
   expiry date, cost price and selling price. What expires first is sold
   first. A low stock level per medicine. Warnings before medicines expire.
4. **Receive stock**, by the method each pharmacy prefers, simplest first:
   - picking from the list and typing the count;
   - scanning the barcode with the phone camera or a cheap scanner
     (under 20,000 naira);
   - uploading the supplier's spreadsheet, which is matched to the
     medicine list and then approved line by line.
   - speaking the names (see "Three ways" below), each line confirmed;
   - later, as a paid extra (see section 6): reading a photo of the
     supplier's invoice.
5. **Orders to the supplier.** The app prepares the list from what is low.
   It is sent to the supplier on WhatsApp or as a printout. When the goods
   come, each line is ticked "Arrived as ordered", or changed to what came:
   the count, the strength and the unit (sachet, card, bottle and so on).
   Then the stock goes up on its own.
6. **Sales.** Search or scan, pick the count and unit, and the stock comes
   off on its own. Paid by cash, transfer or POS. A receipt to print or
   send.
7. **Reports for the owner.** Today's sales, sales by medicine and by
   staff, what the stock is worth, what is low, what expires soon.

**Customer details (decided 2026-12-08, request 304):** kept by default,
because they come with a prescription; the owner can switch it off.

**Three ways to find a medicine, everywhere (request 305, 2026-12-08):**
- **Search** by the first letters.
- **Scan** a barcode: the camera on a phone (iPhone or Android), or a
  plugged in scanner, which types into the search box by itself. A barcode
  seen for the first time is taught once ("Which medicine is this?") and
  then known for everybody in that pharmacy.
- **Speak** the name. The app shows the 2 or 3 nearest medicines on the
  list, or just one when it heard clearly, and the person taps the right
  one. In Receive stock, many names can be said in a row; each is added as
  "heard, please confirm" and the person confirms each line. A scanned
  barcode, a spreadsheet or a typed invoice counts as sure; a spoken line
  always waits for the person's confirm.

## 4b. Clinics, doctors and prescriptions (request 304, his design)

Anthony, 2026-12-08. Built after the medicine list, stock and walk in sales
(step 2 to 6), because a prescription is picked from the medicine list
(order agreed 2026-12-08).

1. **Two ways to join.** A place joins either as **a pharmacy** (drugstore
   only: owner, pharmacist, sales, store keeper) or as **a clinic with a
   pharmacy**, which also gets the **doctor** role.
2. **A doctor writes a prescription**: the patient's name, then each
   medicine, strength, dose, how often and how many days, then Send.
3. **Where it goes.** By default to the clinic's own pharmacy, with no
   consent tick, because the details stay inside the clinic. The doctor can
   change it and pick another pharmacy on the platform close by, including
   one that joined as just a pharmacy. Then the doctor ticks that the
   patient agreed (NDPA 2023).
4. **The pharmacist sees it arrive** and dispenses, as in Rhema. The sale is
   recorded against the prescription, with the patient's name.
5. **Not in stock: sent back.** Any medicine the pharmacy does not have, the
   pharmacist sends back to the doctor with the reason. The doctor then
   sends it to another pharmacy, or leaves it. A pharmacy that sends a
   prescription back keeps none of the patient's details: its history shows
   only "Prescription from Dr X, sent back".
6. **History.** A dispensed prescription shows in the pharmacy's history
   with the doctor, what was sold and the amounts.
7. **Walk in sales stay.** Someone comes with a paper prescription, or none,
   and the medicines are picked and sold as usual.
8. **Patient details** that come with a prescription are kept by default; the
   owner can switch this off.

**How a real shop works (request 374, his visit and answers, 2026-12-29).**
Built in this order:

1. **Finding a medicine.** One big list every shop searches (over 9,000, from
   NAFDAC's public register, `ops/medicine_catalogue.py`), so nobody types a
   name. A line joins the shop's own list when they choose it. What a shop
   adds itself stays on its own list. Then scan and voice.
2. **Deliveries.** Check what came against the supplier's list, and count
   what is on the shelf before adding. Pick the medicine, the best before
   date, the number; the app keeps the entry date itself. A delivery is
   50 to 100 different items.
3. **Selling, with the customer's screen.** The nearest expiry is ticked first, and the seller may choose another.
   The customer's screen has its own address, installs by itself, and shows
   the sale as it is typed. It clears after payment; the sale stays in history.
4. **Returns.** From the history, by the medicine sold, by the person who sold
   it or the admin. Up to 24 hours, then refused. A place may choose a shorter
   time, or none once the customer has left.
5. **Closing the day.** What each seller sold against the money they have:
   short or over, by name. The admin decides what happens about a shortage.

POS payments come in by themselves through the shop's own POS account.

## 5. Made up data for the demo

The demo carries a made up pharmacy with made up stock, suppliers and
sales, so the client can press every button. No real person's details.

## 6. What needs a paid service (noted, not bought)

| Piece | Service | Why |
|---|---|---|
| The database | A new Supabase account (you set it up) | Live and testing |
| Reading an invoice photo | An AI reading service | Paid per page |
| Speaking medicine names | The phone or browser's own speech recognition | Free; a paid speech service only if it hears badly |
| SMS or WhatsApp reminders | An SMS or WhatsApp provider | Paid per message; the pharmacy buys credits |
| POS sales coming in by themselves | Moniepoint and OPay (they send a message the moment a POS payment happens) | Free to receive, needs the pharmacy's own account keys |
| Monthly subscription | A payment service such as Paystack | Takes a share of each payment |

A POS or bank payment says how much was paid, never which medicines. So
the sale is rung up in the app (that takes the stock off), and the POS
payment is matched to it. A payment with no sale, or a sale with no
payment, is shown to the owner.

## 7. Later (request 297), planned for now, built after the first version

1. Pharmacies see each other's stock near them and send a prescription to
   one. A prescription crossing between businesses is patient data, so
   how it is shared is asked before it is built.
2. Hospitals show their services near you, with phone and WhatsApp, each
   keeping its own profile.
3. The supplier ticks the order on the platform, and the pharmacy confirms
   when the goods arrive.
4. A forum last, maybe never (medforum.stellaxafe.com).

The database is shaped now so these fit later without starting again:
suppliers are their own records, and every pharmacy has an address and
an area.

## 8. What you need to do, and when

Nothing yet. Until the new Supabase account exists, everything runs on a
local database here and in GitHub's checks. When it is time to put the
demo online, I will ask for:

1. The new Supabase account, with two projects: pharmacy and
   pharmacy-testing.
2. A Cloudflare key for the StellaXafe account, so GitHub can deploy.
