// Tests for the store's dates, numbers and joining (request 374).
import { describe, expect, it } from 'vitest'
import { countStore } from '../medicines/counts'
import {
  countWords,
  daysLeft,
  expiryState,
  expiryWords,
  groupStock,
  lastDay,
  waysToCount,
  type StockMedicine,
} from './stock'

const amoxicillin: StockMedicine = {
  id: 1,
  name: 'Amoxicillin',
  strength: '500 mg',
  unit: 'capsule',
  kind: 'medicine',
  per_card: 10,
  per_pack: 100,
}

describe('dates', () => {
  it('a month and a year are good to the last day', () => {
    expect(lastDay(2028, 6)).toBe('2028-06-30')
    expect(lastDay(2028, 2)).toBe('2028-02-29')
    expect(lastDay(2027, 12)).toBe('2027-12-31')
  })
  it('shows a day only when the pack has one', () => {
    expect(expiryWords('2028-06-30')).toBe('June 2028')
    expect(expiryWords('2028-06-10')).toBe('10 June 2028')
    expect(expiryWords(null)).toBe('No expiry date')
  })
  it('is still good on its last day, and expired the day after', () => {
    expect(daysLeft('2027-01-31', '2027-01-31')).toBe(0)
    expect(expiryState('2027-01-31', 90, '2027-01-31')).toBe('close')
    expect(expiryState('2027-01-31', 90, '2027-02-01')).toBe('expired')
    expect(expiryState('2027-05-01', 90, '2027-01-31')).toBe('close')
    expect(expiryState('2027-05-02', 90, '2027-01-31')).toBe(null)
    expect(expiryState(null, 90)).toBe(null)
  })
})

describe('numbers', () => {
  it('are said in packs, with what is over', () => {
    expect(countWords(300, amoxicillin)).toBe('3 packs')
    expect(countWords(120, amoxicillin)).toBe('1 pack and 20 capsules')
    expect(countWords(1, amoxicillin)).toBe('1 capsule')
    expect(countWords(1500, { unit: 'bottle', per_pack: null })).toBe('1,500 bottles')
  })
  it('can be counted in packs, cards or the unit', () => {
    expect(waysToCount(amoxicillin).map((one) => one.label)).toEqual(['Packs', 'Cards', 'Capsules'])
    expect(waysToCount({ ...amoxicillin, per_card: 14, per_pack: 14 }).map((o) => o.label)).toEqual(
      ['Packs', 'Capsules'],
    )
    expect(
      waysToCount({ ...amoxicillin, unit: 'bottle', per_card: null, per_pack: 1 }).map(
        (one) => one.label,
      ),
    ).toEqual(['Bottles'])
  })
})

describe('the store', () => {
  const line = (expires_on: string | null, remaining: number) => ({
    medicine_id: 1,
    expires_on,
    remaining,
    medicine: amoxicillin,
  })
  it('joins the same date, keeps other dates apart, nearest first', () => {
    const [one] = groupStock([
      line('2029-01-31', 100),
      line('2028-06-30', 50),
      line('2028-06-30', 50),
    ])
    expect(one.total).toBe(200)
    expect(one.batches).toEqual([
      { expires_on: '2028-06-30', remaining: 100 },
      { expires_on: '2029-01-31', remaining: 100 },
    ])
  })
  it('counts each medicine once, by its nearest date', () => {
    const store = groupStock([
      line('2027-01-31', 5),
      line('2029-01-31', 5),
      { ...line('2026-12-01', 5), medicine_id: 2 },
      { ...line(null, 5), medicine_id: 3 },
    ])
    expect(countStore(store, 90, '2026-12-29')).toEqual({ inStore: 3, close: 1, expired: 1 })
  })
  it('drops what is finished', () => {
    expect(groupStock([line('2028-06-30', 0)])).toEqual([])
  })
})
