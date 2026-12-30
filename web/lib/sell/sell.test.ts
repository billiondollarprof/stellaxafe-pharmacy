// Tests for prices, expiry dates and one sale (requests 374 and 384).
import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { InStore, StockMedicine } from '../stock/stock'
import { addUp, naira, priceWords, readPrice, savePrices, sellWays, times } from './prices'
import {
  canSell,
  leftAfter,
  makeSale,
  nearestDate,
  priceLine,
  takeFrom,
  tapDate,
  toSend,
  totalOf,
  type Line,
} from './sell'

const medicine: StockMedicine = {
  id: 1,
  name: 'Amoxicillin',
  strength: '500 mg',
  unit: 'capsule',
  kind: 'medicine',
  per_card: 10,
  per_pack: 100,
  price_pack: 4500,
  price_card: 500,
  price_unit: null,
}
const dates = [
  { expires_on: '2020-01-31', remaining: 50 },
  { expires_on: '2090-01-31', remaining: 15 },
  { expires_on: '2091-01-31', remaining: 200 },
]
const store: InStore[] = [{ medicine, total: 265, batches: dates }]
const line = (more: Partial<Line> = {}): Line => ({
  key: 1,
  medicineId: 1,
  way: 'card',
  count: 1,
  take: [{ expires_on: '2090-01-31', units: 10 }],
  ...more,
})

describe('prices', () => {
  it('are read as people type them, and nothing else is', () => {
    expect(readPrice('4,500')).toBe(4500)
    expect(readPrice('₦ 45.50')).toBe(45.5)
    for (const wrong of ['', '0', '.', '1.234', '5.5.5', '99999999'])
      expect(readPrice(wrong)).toBe(null)
  })
  it('are shown with kobo only when there is some', () => {
    expect(naira(4500)).toBe('₦4,500')
    expect(naira(4500.5)).toBe('₦4,500.50')
  })
  it('add up to the kobo', () => {
    expect(times(0.1, 3)).toBe(0.3)
    expect(times(19.99, 100)).toBe(1999)
    expect(addUp([0.1, 0.2])).toBe(0.3)
  })
  it('are for a pack or a card only when its size is known', () => {
    const ways = (more: Partial<StockMedicine>) =>
      sellWays({ ...medicine, ...more }).map((one) => one.way)
    expect(ways({})).toEqual(['pack', 'card', 'unit'])
    expect(ways({ per_card: null, per_pack: null })).toEqual(['unit'])
    expect(ways({ per_card: 14, per_pack: 14 })).toEqual(['pack', 'unit'])
    expect(ways({ per_card: null, per_pack: 1 })).toEqual(['unit'])
  })
  it('are said for what has one', () => {
    expect(priceWords(medicine)).toBe('₦4,500 a pack · ₦500 a card')
    expect(priceWords({ ...medicine, price_pack: null, price_card: null })).toBe('')
  })
  it('send only what changed, and nothing when nothing did', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    const client = { rpc } as unknown as SupabaseClient
    expect(await savePrices(client, 1, {})).toBe(null)
    expect(rpc).not.toHaveBeenCalled()
    await savePrices(client, 1, { card: 600, pack: 0 })
    expect(rpc).toHaveBeenCalledWith('set_prices', {
      med_id: 1,
      unit_price: null,
      card_price: 600,
      pack_price: 0,
    })
  })
})

describe('expiry dates', () => {
  it('starts at the nearest good one, never an expired one', () => {
    expect(nearestDate(dates)?.expires_on).toBe('2090-01-31')
    expect(takeFrom(dates, ['2020-01-31'], 10)).toEqual({ take: [], short: 10 })
  })
  it('one tap changes to another date', () => {
    expect(tapDate(dates, ['2090-01-31'], '2091-01-31', 10)).toEqual(['2091-01-31'])
  })
  it('one tap adds a date when the first has too few', () => {
    const ticked = tapDate(dates, ['2090-01-31'], '2091-01-31', 20)
    expect(takeFrom(dates, ticked, 20)).toEqual({
      take: [
        { expires_on: '2090-01-31', units: 15 },
        { expires_on: '2091-01-31', units: 5 },
      ],
      short: 0,
    })
  })
  it('counts what is already in this sale', () => {
    expect(leftAfter(dates, [line()], 1)[1].remaining).toBe(5)
    expect(leftAfter(dates, [line()], 2)[1].remaining).toBe(15)
  })
})

describe('a sale', () => {
  it('uses the price on the list now', () => {
    const two = line({ count: 2, take: [{ expires_on: '2091-01-31', units: 20 }] })
    expect(priceLine(two, store)?.amount).toBe(1000)
    expect(totalOf([priceLine(line(), store)!, priceLine(two, store)!])).toBe(1500)
  })
  it('stops a line with no price, a changed size, or nothing in the store', () => {
    expect(priceLine(line({ way: 'unit' }), store)).toBe(null)
    expect(priceLine(line({ count: 2 }), store)).toBe(null)
    expect(priceLine(line({ medicineId: 9 }), store)).toBe(null)
  })
  const answer = async (reply: object) =>
    makeSale(
      { rpc: vi.fn().mockResolvedValue(reply) } as unknown as SupabaseClient,
      'key',
      'cash',
      toSend([priceLine(line(), store)!]),
    )
  it('gives the receipt number, or says what is wrong', async () => {
    expect(await answer({ data: 17, error: null })).toEqual({ number: 17 })
    expect(
      await answer({ error: { code: 'P0001', message: 'The price of Amoxicillin has changed' } }),
    ).toMatchObject({ sure: true, problem: expect.stringContaining('Check the new total') })
  })
  it('does not know when no answer came back, so the same sale is sent again', async () => {
    expect(await answer({ error: { message: 'TypeError: Failed to fetch' } })).toMatchObject({
      sure: false,
    })
  })
  it('is never for the store keeper, unless they have admin access', () => {
    expect(canSell('store_keeper')).toBe(false)
    expect(canSell('store_keeper', true)).toBe(true)
    for (const role of ['admin', 'pharmacist', 'sales']) expect(canSell(role)).toBe(true)
  })
})
