/*
 * lib/stock/count-in.test.ts: what a delivery is counted in (request 380).
 */
import { describe, expect, it } from 'vitest'
import { missingSizes, sizeOf, usualWay, waysToCount, wayWord } from './count-in'
import type { StockMedicine } from './stock'

const tablet: StockMedicine = {
  id: 1,
  name: 'Paracetamol',
  strength: '1 g',
  unit: 'tablet',
  kind: 'medicine',
  per_card: null,
  per_pack: null,
}
const as = (changed: Partial<StockMedicine>) => ({ ...tablet, ...changed })

describe('how a delivery came', () => {
  it('offers a tablet in packs, cards, tablets and cartons', () => {
    expect(waysToCount(tablet)).toEqual(['pack', 'card', 'unit', 'carton'])
    expect(waysToCount(as({ per_card: 14, per_pack: 14 }))).toEqual(['pack', 'unit', 'carton'])
  })
  it('offers sachets, bottles and supplies in their own words, never cards', () => {
    expect(waysToCount(as({ unit: 'sachet' }))).toEqual(['pack', 'unit', 'carton'])
    expect(waysToCount(as({ unit: 'bottle' }))).toEqual(['unit', 'carton'])
    expect(waysToCount(as({ unit: 'bottle', per_pack: 12 }))).toEqual(['pack', 'unit', 'carton'])
    expect(waysToCount(as({ unit: 'tablet', kind: 'supply' }))).not.toContain('card')
    expect(wayWord('unit', as({ unit: 'sachet' }))).toBe('sachets')
    expect(wayWord('carton', tablet, 1)).toBe('carton')
  })
  it('starts at the usual one', () => {
    expect(usualWay(tablet)).toBe('pack')
    expect(usualWay(as({ unit: 'sachet' }))).toBe('unit')
    expect(usualWay(as({ unit: 'sachet', per_pack: 50 }))).toBe('pack')
  })
  it('asks only for a size that is not known, the pack before the carton', () => {
    expect(missingSizes('pack', tablet)).toEqual(['pack'])
    expect(missingSizes('carton', tablet)).toEqual(['pack', 'carton'])
    expect(missingSizes('carton', as({ per_pack: 100 }))).toEqual(['carton'])
    expect(missingSizes('carton', as({ unit: 'bottle' }))).toEqual(['carton'])
    expect(missingSizes('carton', as({ per_carton: 1000 }))).toEqual([])
    expect(missingSizes('unit', tablet)).toEqual([])
  })
  it('has no total until the size is known', () => {
    expect(sizeOf('pack', { card: null, pack: null, carton: null })).toBeNull()
    expect(sizeOf('unit', { card: null, pack: null, carton: null })).toBe(1)
  })
})
