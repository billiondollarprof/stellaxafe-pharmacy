/*
 * scripts/screens/sales-made.cjs: made up sales already made, and the screens
 * of a return (request 390), for the checks.
 *
 * Why: kept apart so screens-list.cjs does not grow with each feature.
 *
 * Never: put a real person's details here. Made up data only.
 */
const ME = '00000000-0000-0000-0000-0000000000e1'
const hoursAgo = (hours) => new Date(Date.now() - hours * 3600 * 1000).toISOString()
const from = (expires_on, units) => ({ units, batch: { expires_on } })

// ===== 1. Sales =====
// line: [medicine id, sold as, how many, price, units, the dates it came from]
const sold = (medicines, id, paid_by, total, hours, lines, more = {}) => ({
  id,
  number: id,
  paid_by,
  total,
  created_at: hoursAgo(hours),
  sold_by: id === 2 ? 'somebody-else' : ME,
  seller: { full_name: id === 2 ? 'Bisi Ade' : 'Chioma Eze' },
  returns: [],
  paid_with: null,
  ...more,
  lines: lines.map(([medicineId, sold_as, count, price, units, parts], index) => ({
    id: id * 10 + index,
    sold_as,
    count,
    units,
    price,
    amount: count * price,
    medicine: medicines.find((one) => one.id === medicineId),
    parts,
  })),
})

// Sale 3 came from two dates. Sale 4 has one line, and one of its two cards is
// back already. Sale 1 and 2 are older than 24 hours.
const salesMade = (medicines) => [
  sold(medicines, 4, 'cash', 1000, 0.2, [[2, 'card', 2, 500, 20, [from('2028-06-30', 20)]]], {
    returns: [
      {
        id: 1,
        number: 1,
        total: 500,
        created_at: hoursAgo(0.1),
        lines: [{ line_id: 40, count: 1, parts: [] }],
      },
    ],
  }),
  sold(medicines, 3, 'transfer', 5000, 1, [
    [2, 'pack', 1, 4500, 100, [from('2028-06-30', 60), from('2029-01-31', 40)]],
    [2, 'card', 1, 500, 10, [from('2029-01-31', 10)]],
  ]),
  sold(medicines, 2, 'cash', 1250.5, 30, [[7, 'unit', 1, 1250.5, 1, [from('2028-06-30', 1)]]]),
  sold(medicines, 1, 'pos', 400, 31, [[6, 'card', 2, 200, 20, [from('2028-06-30', 20)]]]),
]

// ===== 2. The screens =====
const PLACE = [{ id: 1, expiry_alert_days: 90, return_minutes: 1440 }]
const returnScreens = (sales, home) => {
  const extra = {
    ...home,
    'rest/v1/sales': sales,
    'rest/v1/places': PLACE,
    'rpc/return_reasons': [],
  }
  return [
    {
      path: '/returns/',
      role: 'owner',
      waitFor: 'from the last 24 hours',
      extra,
      mustSee: ['Amoxicillin and 1 more', '₦500 returned', 'Chioma Eze'],
    },
    {
      path: '/returns/?sale=4',
      role: 'sales',
      waitFor: 'Do not sell again',
      extra,
      mustSee: ['1 returned already', 'Wrong medicine', 'Other', 'Say why it comes back.'],
    },
    {
      path: '/returns/?sale=3',
      role: 'owner',
      waitFor: 'Tick what comes back',
      extra,
      mustSee: ['Give the money back', 'Change for another'],
    },
    {
      path: '/returns/',
      role: 'owner',
      waitFor: 'This pharmacy does not take returns.',
      extra: { ...extra, 'rest/v1/places': [{ ...PLACE[0], return_minutes: 0 }] },
    },
  ]
}
module.exports = { salesMade, returnScreens, PLACE }
