/*
 * scripts/screens/screens-list.cjs: every screen of the app, with the text
 * that shows it has loaded, and who should open it. Used by the layout
 * check (scripts/overflow-audit.cjs) and the click-through check
 * (scripts/screens/clickthrough.cjs). Add a screen here when it is built.
 *
 * Fields: path, waitFor (text that shows it loaded), role (admin, the
 * default, pharmacist or sales), press (a button to press first), mustSee
 * (text that must be on the screen), extra (made up rows by part of a URL).
 *
 * Never: put a real person's details here. Made up data only.
 */
const hoursAgo = (hours) => new Date(Date.now() - hours * 3600 * 1000).toISOString()

// A made up invitation, waiting.
const INVITES = [
  {
    id: 1,
    email: 'bisi.ade@example.com',
    full_name: 'Bisi Ade',
    role: 'pharmacist',
    status: 'waiting',
    created_at: hoursAgo(2),
    expires_at: new Date(Date.now() + 70 * 3600 * 1000).toISOString(),
    token: 'made-up-token',
  },
]

// A made up second person on the staff list.
const PHARMACIST = {
  id: '00000000-0000-0000-0000-0000000000e2',
  full_name: 'Bisi Ade',
  email: 'bisi.ade@example.com',
  role: 'pharmacist',
  can_admin: false,
  is_active: true,
  revoked_at: null,
}

// A made up medicine list: settled lines, starter lines not checked yet,
// one switched off, and one added by sales that waits for a confirm.
const line = (id, name, strength, unit, more = {}) => ({
  id,
  name,
  strength,
  unit,
  kind: 'medicine',
  per_card: 10,
  per_pack: 100,
  status: 'standard',
  source: 'pharmacy',
  is_active: true,
  added_by: null,
  confirmed_at: hoursAgo(30),
  barcodes: [],
  ...more,
})
// What the big list answers for the letters "par".
const big = (id, name, ingredient, strength, unit, card, pack) => ({
  id,
  name,
  ingredient,
  strength,
  unit,
  kind: 'medicine',
  per_card: card,
  per_pack: pack,
  prescription_only: name === 'Paramol Codeine',
})
const BIG_LIST = [
  big(901, 'Paramol', 'Paracetamol', '500 mg', 'tablet', 10, 100),
  big(902, 'Emzor Paracetamol', 'Paracetamol', '125 mg/5 ml syrup, 60 ml', 'bottle', null, null),
  big(904, 'Paramol Codeine', 'Paracetamol + Codeine', '500/8 mg', 'tablet', 10, 100),
  big(903, 'Panadol Extra', 'Paracetamol + Caffeine', '500/65 mg', 'tablet', 10, 100),
]
const MEDICINES = [
  line(1, 'Amoxicillin', '250 mg', 'capsule', { price_pack: 3200, price_card: 350 }),
  line(2, 'Amoxicillin', '500 mg', 'capsule', {
    barcodes: [{ code: '6151100012345' }],
    price_pack: 4500,
    price_card: 500,
    price_unit: 50,
  }),
  line(3, 'Amoxicillin and clavulanic acid', '625 mg', 'tablet', { per_card: 14, per_pack: 14 }),
  line(4, 'Artemether and lumefantrine', '80/480 mg', 'tablet', {
    per_card: 6,
    per_pack: 6,
    source: 'starter',
    confirmed_at: null,
  }),
  line(5, 'Ibuprofen', '400 mg', 'tablet', { is_active: false }),
  line(6, 'Paracetamol', '500 mg', 'tablet', {
    per_card: 12,
    per_pack: 96,
    price_card: 200,
  }),
  line(7, 'Paracetamol', '125 mg/5 ml', 'bottle', {
    per_card: null,
    per_pack: 1,
    price_unit: 1250.5,
  }),
  line(8, 'Vitamin C', '100 mg', 'tablet', {
    status: 'pending',
    source: 'staff',
    confirmed_at: null,
    per_card: null,
    per_pack: 1000,
  }),
  // Supplies (request 306).
  line(9, 'Crepe bandage', '10 cm', 'roll', { kind: 'supply', per_card: null, per_pack: 12 }),
  line(10, 'Crepe bandage', '15 cm', 'roll', { kind: 'supply', per_card: null, per_pack: 12 }),
  line(11, 'Examination gloves', '100', 'box', {
    kind: 'supply',
    per_card: null,
    per_pack: null,
    source: 'starter',
    confirmed_at: null,
  }),
  line(12, 'Syringe and needle', '5 ml', 'piece', {
    kind: 'supply',
    per_card: null,
    per_pack: 100,
  }),
]

// What is in the made up store: three dates of one medicine, one past its
// date, and gloves with none.
const daysOn = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
const batch = (medicineId, expires_on, remaining) => ({
  medicine_id: medicineId,
  expires_on,
  remaining,
  medicine: MEDICINES.find((one) => one.id === medicineId),
})
const STORE = [
  batch(2, daysOn(40), 120),
  batch(2, '2028-06-30', 200),
  batch(2, '2029-01-31', 100),
  batch(6, daysOn(-3), 12),
  batch(7, '2028-03-31', 24),
  batch(11, null, 6),
]
module.exports.STORE = STORE
// The record of who changed which number (374).
const CHANGES = [
  [3, '2028-06-30', 300, 200, 'Counted the shelf'],
  [2, daysOn(-20), 30, 0, 'Expired'],
  [1, '2029-01-31', 100, 100, 'Counted the shelf'],
].map(([id, expires_on, was, now_is, reason]) => ({
  id,
  expires_on,
  was,
  now_is,
  reason,
  created_at: new Date(Date.now() - (4 - id) * 86400000).toISOString(),
  person: { full_name: 'Chioma Eze' },
}))
module.exports.CHANGES = CHANGES
module.exports.MEDICINES = MEDICINES
// The charts on Home (388): a week with a quiet Sunday, and what sold most.
const INSIGHT = {
  steps: [18500, 24750.5, 21300, 0, 32400, 27900, 41250].map((total, index) => ({
    day: daysOn(index - 6),
    sales: total ? 4 + index : 0,
    total,
  })),
  best: [
    ['Artemether and lumefantrine', '80/480 mg', 57500],
    ['Amoxicillin', '500 mg', 40500],
    ['Paracetamol', '500 mg', 28400],
    ['Vitamin C', '100 mg', 21200],
    ['Crepe bandage', '10 cm', 18500.5],
  ].map(([name, strength, total]) => ({ name, strength, total })),
}
module.exports.INSIGHT = INSIGHT
const HOME = {
  'rest/v1/stock_batches': STORE,
  'rest/v1/places': [{ id: 1, expiry_alert_days: 90 }],
  'rpc/sales_insight': INSIGHT,
  get 'rest/v1/sales'() {
    return SALES
  },
}
const SHORT = [
  { units: 20, expires_on: '2027-06-30', medicine: STORE[0].medicine },
  { units: 3, expires_on: null, medicine: STORE[STORE.length - 1].medicine },
]
const ONE = {
  'rest/v1/medicines': MEDICINES,
  'rest/v1/stock_batches': STORE.filter((one) => one.medicine_id === 2),
}

// Sales already made (374).
const sold = (id, paid_by, total, hours, lines) => ({
  id,
  number: id,
  paid_by,
  total,
  created_at: hoursAgo(hours),
  seller: { full_name: id === 2 ? 'Bisi Ade' : 'Chioma Eze' },
  lines: lines.map(([medicineId, sold_as, count, price], index) => ({
    id: id * 10 + index,
    sold_as,
    count,
    price,
    amount: count * price,
    medicine: MEDICINES.find((one) => one.id === medicineId),
  })),
})
const SALES = [
  sold(3, 'transfer', 5000, 1, [
    [2, 'pack', 1, 4500],
    [2, 'card', 1, 500],
  ]),
  sold(2, 'cash', 1250.5, 30, [[7, 'unit', 1, 1250.5]]),
  sold(1, 'pos', 400, 31, [[6, 'card', 2, 200]]),
]
module.exports.SALES = SALES

const SHOWING = {
  number: 1,
  place: 'Made Up Pharmacy',
  showing: {
    state: 'selling',
    lines: [
      ['Artemether and lumefantrine 80/480 mg', '1 pack, ₦2,500 each', 2500],
      ['Amoxicillin 500 mg', '1 card of 10 capsules, ₦500 each', 500],
      ['Paracetamol 125 mg/5 ml', '1 bottle, ₦1,250.50 each', 1250.5],
      ['Examination gloves 100', '2 boxes, ₦4,000 each', 8000],
    ].map(([name, what, amount], index) => ({ key: index, name, what, amount })),
    total: 12250.5,
  },
}

module.exports.SCREENS = [
  // Home is different for every role.
  {
    path: '/',
    waitFor: 'Made Up Pharmacy',
    extra: HOME,
    mustSee: [
      'Receive stock',
      'Invite staff',
      'close to expiry.',
      'Sales this week',
      '₦166,100.50',
      'Sells most this week',
      'Sold recently',
      'See all sales',
    ],
  },
  {
    path: '/',
    waitFor: 'Made Up Pharmacy',
    role: 'owner',
    extra: HOME,
    mustSee: ['Sell', 'Receive stock', 'Sales history', 'Orders'],
  },
  { path: '/', waitFor: 'Made Up Pharmacy', role: 'pharmacist', mustSee: ['Receive stock'] },
  {
    path: '/',
    waitFor: 'Made Up Pharmacy',
    role: 'sales',
    extra: HOME,
    mustSee: [
      'Returns',
      'Medicines on the list',
      'Your sales this week',
      'You sell most this week',
    ],
  },
  {
    path: '/',
    waitFor: 'Made Up Pharmacy',
    role: 'store_keeper',
    mustSee: ['Receive stock', 'Orders'],
  },
  // Staff, for the admin: the list, then Invite, then Activity.
  {
    path: '/admin/',
    waitFor: 'Staff (',
    extra: { __staffList: [PHARMACIST] },
    mustSee: ['Bisi Ade'],
  },
  {
    path: '/admin/',
    waitFor: 'Staff (',
    press: 'Invite',
    extra: { 'rest/v1/staff_invites': INVITES },
    mustSee: ['Invite a new staff member', 'Send invitation', 'Copy link'],
  },
  { path: '/admin/', waitFor: 'Staff (', press: 'Activity', mustSee: ['Chioma Eze'] },
  {
    path: '/admin/',
    waitFor: 'Staff (',
    press: 'Our place',
    extra: {
      'rest/v1/places': [{ id: 1, name: 'Made Up Pharmacy', country: 'Nigeria', state: 'Delta' }],
    },
    mustSee: ['Business phone number', 'Local government'],
  },
  // Medicines: the list, a medicine opened, the form, and as sales.
  {
    path: '/medicines/',
    waitFor: 'Paracetamol',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Waiting for your confirm (1)', 'Vitamin C', '2 strengths'],
  },
  {
    path: '/medicines/',
    waitFor: 'Paracetamol',
    press: 'Paracetamol 2 strengths',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['125 mg/5 ml', 'Add another strength', 'Change', 'Add to store'],
  },
  {
    path: '/medicines/',
    waitFor: 'Paracetamol',
    press: 'Add a medicine',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['How many on a card', 'Not known', 'Save'],
  },
  {
    path: '/medicines/',
    waitFor: 'Paracetamol',
    role: 'sales',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Add a medicine'],
  },
  // The big list (request 374): what is not on the own list yet.
  {
    path: '/medicines/',
    waitFor: 'Paracetamol',
    type: 'par',
    extra: { 'rest/v1/medicines': MEDICINES, 'rpc/search_catalogue': BIG_LIST },
    mustSee: [
      'Prescription only',
      'Add from the big list',
      'Panadol Extra',
      'Paracetamol + Caffeine',
    ],
  },
  {
    path: '/medicines/?tab=supplies',
    waitFor: 'Crepe bandage',
    press: 'Crepe bandage 2 sizes',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Supplies (3)', '15 cm', 'Add another size'],
  },
  {
    path: '/medicines/?tab=supplies',
    waitFor: 'Crepe bandage',
    press: 'Add a supply',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Add a supply', 'Choose the size', 'How many in a pack'],
  },
  // What is in the store, one opened, and what is close to expiry (374).
  {
    path: '/stock/',
    waitFor: 'Paracetamol',
    extra: HOME,
    mustSee: ['In the store (4)', 'Close to expiry (2)', 'Expired', 'Receive stock'],
  },
  {
    path: '/stock/?tab=expiry',
    waitFor: 'Amoxicillin',
    extra: HOME,
    mustSee: ['Alert how many days before', '40 days left'],
  },
  { path: '/stock/', waitFor: 'Paracetamol', role: 'sales', extra: HOME, mustSee: ['Expired'] },
  // More sold with no internet than the store had (389).
  {
    path: '/stock/',
    waitFor: 'Short: count them',
    extra: { ...HOME, 'rest/v1/stock_short': SHORT },
    mustSee: ['20 capsules short', 'Count it', 'Checked'],
  },
  {
    path: '/',
    waitFor: '2 medicines are short',
    extra: { ...HOME, 'rest/v1/stock_short': SHORT },
    mustSee: ['Count them.'],
  },
  {
    path: '/sell/',
    waitFor: 'This sale',
    role: 'sales',
    extra: { ...HOME, __waiting: true },
    press: '1 sale not accepted',
    mustSee: ['Kept on this device', 'Sends by itself', 'Show the store owner.'],
  },
  // An expired one opened, then counting the shelf (374).
  {
    path: '/stock/',
    waitFor: 'Paracetamol',
    extra: HOME,
    open: /^Paracetamol 500 mg/,
    mustSee: ['Take expired off', 'Count or correct'],
  },
  {
    path: '/stock/count/?medicine=2',
    waitFor: 'Counted the shelf',
    extra: { ...ONE, 'rest/v1/stock_changes': CHANGES },
    press: '+ Another expiry date',
    mustSee: ['Packs there', 'Loose capsules', '1 pack fewer', 'Expiry date 4', 'Save the count'],
  },
  {
    path: '/stock/count/?medicine=11',
    waitFor: 'Counted the shelf',
    extra: { ...ONE, 'rest/v1/stock_batches': STORE.filter((one) => one.medicine_id === 11) },
    mustSee: ['Boxes there', 'No expiry date'],
  },
  // Stock in: the list before a letter is typed, the search, then one
  // medicine with what is left of it.
  {
    path: '/stock/in/',
    waitFor: 'Supplies',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Amoxicillin', 'Paracetamol'],
  },
  {
    path: '/stock/in/',
    waitFor: 'Supplies',
    type: 'par',
    extra: { 'rest/v1/medicines': MEDICINES, 'rpc/search_catalogue': BIG_LIST },
    mustSee: ['Panadol Extra', 'Add a new medicine'],
  },
  // A scanned barcode no medicine has yet (request 305).
  {
    path: '/stock/in/?code=4006381333931',
    waitFor: 'Which medicine is this?',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Barcode 4006381333931', 'It is not on the list: add it', 'Scan', 'Speak'],
  },
  {
    path: '/stock/in/?medicine=2',
    waitFor: 'How did it come?',
    press: '+ Another expiry date',
    extra: ONE,
    mustSee: [
      'June 2028',
      '4 packs and 20 capsules left',
      'Expiry date 2',
      'Cartons',
      'Expiry month',
    ],
  },
  {
    path: '/stock/in/?medicine=11',
    waitFor: 'How did it come?',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['It has no expiry date', 'None left', 'Boxes', 'Selling price'],
  },
  // A pack size nobody has entered is asked, once (request 380).
  {
    path: '/stock/in/?medicine=2',
    waitFor: 'How did it come?',
    press: 'Cartons',
    extra: {
      'rest/v1/medicines': MEDICINES.map((one) => ({ ...one, per_pack: null, per_card: null })),
    },
    mustSee: ['are in 1 pack?', 'How many packs are in 1 carton?'],
  },
  // Selling (374, 384): the list, a medicine with three dates, one with only
  // an expired date, one with no price, and a sale waiting to be paid.
  {
    path: '/sell/',
    role: 'owner',
    waitFor: 'This sale',
    extra: HOME,
    mustSee: ['₦4,500 a pack', 'No price yet', 'Nothing yet.'],
  },
  {
    path: '/sell/?medicine=2',
    waitFor: 'Sell it as',
    role: 'sales',
    extra: HOME,
    mustSee: ['How many', 'June 2028', '2 packs left', 'Add to the sale', '₦500'],
  },
  {
    path: '/sell/?medicine=6',
    role: 'owner',
    waitFor: 'Sell it as',
    extra: HOME,
    mustSee: ['Expired', 'Tick an expiry date.'],
  },
  {
    path: '/sell/?medicine=11',
    role: 'owner',
    waitFor: 'It has no price yet',
    extra: HOME,
    mustSee: ['Enter the price'],
  },
  {
    path: '/history/',
    role: 'owner',
    waitFor: 'Sales history',
    extra: { 'rest/v1/sales': SALES },
    mustSee: ['Today', 'Amoxicillin and 1 more', 'Chioma Eze', 'Bisi Ade', '₦1,250.50'],
  },
  {
    path: '/medicines/?change=2',
    waitFor: 'Change Amoxicillin',
    extra: { 'rest/v1/medicines': MEDICINES },
    mustSee: ['Selling price', 'Barcodes', '6151100012345', 'Take off'],
  },
  // The customer's screen (374): its code, the welcome, a sale, and paid.
  { path: '/screen/', waitFor: 'type this:', extra: { 'rpc/look_at_screen': null } },
  {
    path: '/screen/',
    waitFor: 'Welcome to',
    extra: { 'rpc/look_at_screen': { number: 1, place: 'Made Up Pharmacy', showing: null } },
  },
  {
    path: '/screen/',
    waitFor: 'Total',
    extra: { 'rpc/look_at_screen': SHOWING },
    mustSee: ['Made Up Pharmacy', 'Artemether and lumefantrine', '₦12,250.50'],
  },
  {
    path: '/screen/',
    waitFor: 'Paid. Thank you',
    extra: {
      'rpc/look_at_screen': {
        ...SHOWING,
        showing: { state: 'paid', lines: [], total: 12250.5 },
      },
    },
    mustSee: ['₦12,250.50'],
  },
  { path: '/install/', waitFor: 'Get amaraMED on every device', mustSee: ['Back to the app'] },
  // The two documents, open without signing in.
  { path: '/privacy/', waitFor: 'Your rights' },
  { path: '/terms/', waitFor: 'Your account is yours alone' },
]
