/*
 * lib/stock/count-shelf.test.ts: the words and sums of a count (request 374).
 */
import { describe, expect, it } from 'vitest'
import {
  differenceWords,
  expiredOf,
  joinCount,
  joinReasons,
  REASONS,
  splitCount,
} from './count-shelf'
import type { StockMedicine } from './stock'

const capsule: StockMedicine = {
  id: 1,
  name: 'Amoxicillin',
  strength: '500 mg',
  unit: 'capsule',
  kind: 'medicine',
  per_card: 10,
  per_pack: 100,
}

describe('counting the shelf', () => {
  it('splits a number into packs and what is over, and back', () => {
    expect(splitCount(420, 100)).toEqual({ packs: 4, over: 20 })
    expect(splitCount(24, null)).toEqual({ packs: 0, over: 24 })
    expect(splitCount(24, 1)).toEqual({ packs: 0, over: 24 })
    for (const size of [null, 1, 96, 100]) expect(joinCount(splitCount(420, size), size)).toBe(420)
  })
  it('says how many are missing or found', () => {
    const say = (was: number, now_is: number) =>
      differenceWords({ expires_on: null, was, now_is }, capsule)
    expect(say(420, 300)).toBe('1 pack and 20 capsules fewer')
    expect(say(100, 105)).toBe('5 capsules more')
    expect(say(100, 100)).toBe('The same')
  })
  it('offers each reason once, with what people typed', () => {
    expect(
      joinReasons(['Given to the ward', 'expired', 'counted the shelf', 'given to the ward']),
    ).toEqual([...REASONS, 'Given to the ward'])
  })
  it('finds only what has passed its date', () => {
    const batch = (expires_on: string | null) => ({ expires_on, remaining: 1 })
    expect(
      expiredOf([batch('2026-12-28'), batch('2026-12-29'), batch(null)], '2026-12-29'),
    ).toEqual([batch('2026-12-28')])
  })
})
