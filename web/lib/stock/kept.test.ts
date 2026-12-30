/*
 * lib/stock/kept.test.ts: what is left to sell with no internet, and what is
 * short (request 389).
 */
import { describe, expect, it } from 'vitest'
import { lessWaiting } from './kept'
import { groupShort } from './short'
import type { InStore, StockMedicine } from './stock'
import type { SentLine } from '../sell/sell'

const medicine = { id: 2, name: 'Amoxicillin', unit: 'capsule' } as StockMedicine
const store: InStore[] = [
  {
    medicine,
    total: 30,
    batches: [
      { expires_on: '2027-06-30', remaining: 10 },
      { expires_on: null, remaining: 20 },
    ],
  },
]
const sale = (expires_on: string | null, units: number) => ({
  lines: [
    { medicine_id: 2, sold_as: 'unit', count: units, price: 5, take: [{ expires_on, units }] },
  ] as SentLine[],
})

describe('what is left', () => {
  it('takes waiting sales off the date they came from', () => {
    const left = lessWaiting(store, [sale('2027-06-30', 4), sale('2027-06-30', 6), sale(null, 5)])
    expect(left[0].total).toBe(15)
    expect(left[0].batches).toEqual([{ expires_on: null, remaining: 15 }])
  })
  it('leaves the list when the last one is sold, and never goes below 0', () => {
    expect(lessWaiting(store, [sale('2027-06-30', 40), sale(null, 20)])).toEqual([])
  })
  it('changes nothing when nothing waits', () => {
    expect(lessWaiting(store, [])).toBe(store)
  })
})

describe('what is short', () => {
  it('joins one medicine by its dates', () => {
    const rows = [
      { units: 2, expires_on: '2027-06-30', medicine },
      { units: 3, expires_on: '2027-06-30', medicine },
      { units: 1, expires_on: null, medicine },
    ]
    expect(groupShort(rows)).toEqual([
      {
        medicine,
        units: 6,
        dates: [
          { expires_on: '2027-06-30', units: 5 },
          { expires_on: null, units: 1 },
        ],
      },
    ])
  })
})
