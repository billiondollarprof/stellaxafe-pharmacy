// Tests for returns (request 390).
import { describe, expect, it } from 'vitest'
import type { Sale } from './history'
import { changeLines, receiptOf, saleNote } from './history'
import { naira } from './prices'
import { receiptText } from './receipt'
import {
  canStillReturn,
  datesOf,
  freshChoice,
  leftOf,
  mayReturn,
  moneyBack,
  weigh,
} from './returns'

const part = (expires_on: string | null, units: number) => ({ units, batch: { expires_on } })
const sale: Sale = {
  id: 7,
  number: 12,
  paid_by: 'cash',
  total: 2500,
  created_at: '2026-12-31T10:00:00Z',
  sold_by: 'me',
  seller: { full_name: 'Chioma Eze' },
  lines: [
    {
      id: 70,
      sold_as: 'card',
      count: 5,
      units: 50,
      price: 500,
      amount: 2500,
      medicine: { name: 'Amoxicillin', strength: '500 mg', unit: 'capsule' },
      parts: [part('2028-06-30', 30), part('2029-01-31', 20)],
    },
  ],
  returns: [
    {
      id: 1,
      number: 3,
      total: 1000,
      created_at: '2026-12-31T11:00:00Z',
      lines: [{ line_id: 70, count: 2, parts: [part('2029-01-31', 20)] }],
    },
  ],
  paid_with: null,
}
const line = sale.lines[0]

describe('a return', () => {
  it('leaves what has not come back, under its own dates', () => {
    expect(leftOf(sale, line)).toBe(3)
    expect(datesOf(sale, line)).toEqual([{ expires_on: '2028-06-30', remaining: 30 }])
    expect(moneyBack(sale, [{ line_id: 70, count: 3 }])).toBe(1500)
  })
  it('knows the date of what the store did not have, when there is only one', () => {
    const short = { ...line, parts: [part('2028-06-30', 30)] }
    const fresh = { ...sale, returns: [], lines: [short] }
    expect(datesOf(fresh, short)).toEqual([{ expires_on: '2028-06-30', remaining: 50 }])
    expect(datesOf(fresh, { ...line, parts: [] })).toEqual([])
  })
  it('closes at the place’s own time, and when all of it is back', () => {
    const at = (time: string) => new Date(`2026-12-31T${time}Z`)
    expect(canStillReturn(sale, 60, at('10:59:00'))).toBe(true)
    expect(canStillReturn(sale, 60, at('11:00:00'))).toBe(false)
    expect(canStillReturn(sale, 0, at('10:00:00'))).toBe(false)
    const all = { ...sale.returns[0], lines: [{ line_id: 70, count: 5, parts: [] }] }
    expect(canStillReturn({ ...sale, returns: [all] }, 1440, at('10:01:00'))).toBe(false)
  })
  it('belongs to the seller, or the person in charge', () => {
    expect([mayReturn(sale, 'me', false), mayReturn(sale, 'you', false)]).toEqual([true, false])
    expect(mayReturn(sale, 'you', true)).toBe(true)
  })
})

describe('the form', () => {
  const mixed = { ...sale, returns: [] }
  const pick = { ...freshChoice(), count: 4, reason: 'Wrong medicine' }
  it('starts with Do not sell again, and needs a reason', () => {
    expect(weigh(mixed, line, freshChoice()).item).toBeNull()
    expect(weigh(mixed, line, pick).item).toEqual({
      line_id: 70,
      count: 4,
      reason: 'Wrong medicine',
      to_shelf: false,
      take: null,
    })
    expect(weigh(mixed, line, { ...pick, count: 6 }).item).toBeNull()
  })
  it('asks which date is on it when it was sold with two', () => {
    const back = { ...pick, toShelf: true }
    expect(weigh(mixed, line, back)).toMatchObject({ ticked: [], short: 40, item: null })
    const both = weigh(mixed, line, { ...back, ticked: ['2029-01-31', '2028-06-30'] })
    expect(both.item?.take).toEqual([
      { expires_on: '2029-01-31', units: 20 },
      { expires_on: '2028-06-30', units: 20 },
    ])
    // One date left: ticked by itself.
    expect(weigh(sale, line, { ...back, count: 1 }).item?.take).toEqual([
      { expires_on: '2028-06-30', units: 10 },
    ])
  })
  it('never offers the shelf for what is spoilt or expired', () => {
    expect(weigh(mixed, line, { ...pick, toShelf: true, reason: 'Damaged' })).toMatchObject({
      shelf: false,
      toShelf: false,
    })
    const old = { ...line, parts: [part('2020-01-31', 50)] }
    expect(weigh({ ...mixed, lines: [old] }, old, pick).shelf).toBe(false)
  })
})

describe('the words', () => {
  it('show what came back on the receipt and in the history', () => {
    expect(receiptText(receiptOf(sale, 'Shop'))).toContain(': −₦1,000')
    expect(saleNote(sale, '11:00', false)).toBe('11:00 · Receipt 12 · Cash · ₦1,000 returned')
    expect(naira(-500.5)).toBe('−₦500.50')
  })
  it('say who pays the rest when it is changed for another', () => {
    expect(changeLines(700, 200, 'pos', null)[1]).toEqual({ words: 'Paid, POS', amount: 500 })
    expect(changeLines(100, 700, 'cash', 'transfer')[1]).toEqual({
      words: 'Given back, transfer',
      amount: 600,
    })
    expect(changeLines(200, 200, 'cash', null)).toHaveLength(1)
  })
})
