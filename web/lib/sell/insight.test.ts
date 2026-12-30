// The words under the charts on Home (request 388).
import { describe, expect, it } from 'vitest'
import { spread, stepWords } from './insight'

describe('stepWords', () => {
  it('says a day, a month or a year', () => {
    expect(stepWords('2026-12-30', 'week')).toBe('Wed')
    expect(stepWords('2026-12-30', 'month')).toBe('30 Dec')
    expect(stepWords('2026-12-01', 'year')).toBe('Dec')
    expect(stepWords('2026-01-01', 'five_years')).toBe('2026')
    expect(stepWords('2026-12-01', 'year', true)).toBe('December 2026')
  })
})

describe('spread', () => {
  it('keeps the last one, and never more than asked', () => {
    const days = Array.from({ length: 30 }, (_, index) => index)
    const shown = spread(days, 6)
    expect(shown.length).toBeLessThanOrEqual(6)
    expect(shown.at(-1)).toBe(29)
    expect(spread([1, 2, 3], 7)).toEqual([1, 2, 3])
  })
})
