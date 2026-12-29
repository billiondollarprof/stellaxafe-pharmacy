// Tests for who gets which buttons (request 375).
import { describe, expect, it } from 'vitest'
import { BAR, barFor, menuFor, QUICK, quickFor } from './buttons'

const pharmacy = { kind: 'pharmacy' }
const labels = (list: { label: string }[]) => list.map((one) => one.label)

describe('the bar', () => {
  it('never has more than 5 buttons, for any role, even when all is built', () => {
    for (const bar of Object.values(BAR)) {
      expect(bar.length).toBeLessThanOrEqual(5)
      expect(bar[0].label).toBe('Home')
      expect(new Set(bar).size).toBe(bar.length)
    }
  })
  it('holds only buttons that work today', () => {
    for (const role of Object.keys(BAR)) {
      expect(barFor({ role, can_admin: true, place: pharmacy }).every((one) => one.ready)).toBe(
        true,
      )
    }
  })
})

describe('Home', () => {
  it('gives every role exactly 4 buttons', () => {
    for (const role of Object.keys(QUICK)) {
      expect(quickFor({ role, can_admin: false, place: pharmacy })).toHaveLength(4)
    }
  })
  it('gives 4 different colours, so no two look the same', () => {
    for (const four of Object.values(QUICK)) {
      expect(new Set(four.map((one) => one.colour)).size).toBe(4)
    }
  })
  it('never offers the store keeper to sell', () => {
    const keeper = { role: 'store_keeper', can_admin: false, place: pharmacy }
    expect(labels(quickFor(keeper))).not.toContain('Sell')
  })
  it('gives a place with no medicines only Invite staff', () => {
    const admin = { role: 'admin', can_admin: true, place: { kind: 'laboratory' } }
    expect(labels(quickFor(admin))).toEqual(['Invite staff'])
    expect(labels(barFor(admin))).toEqual(['Home', 'Staff'])
  })
})

describe('the menu', () => {
  it('holds Staff for a pharmacist with admin access, and not without it', () => {
    const pharmacist = { role: 'pharmacist', can_admin: true, place: pharmacy }
    expect(labels(menuFor(pharmacist))).toEqual(['Stock in', 'Staff'])
    expect(labels(barFor(pharmacist))).not.toContain('Staff')
    expect(labels(menuFor({ ...pharmacist, can_admin: false }))).toEqual(['Stock in'])
  })
  it('gives sales the stock to look at, and never Stock in', () => {
    const sales = { role: 'sales', can_admin: false, place: pharmacy }
    expect(labels(menuFor(sales))).toEqual(['Stock'])
  })
  it('never repeats what is in the bar', () => {
    for (const role of Object.keys(BAR)) {
      const person = { role, can_admin: true, place: pharmacy }
      expect(menuFor(person).filter((one) => barFor(person).includes(one))).toEqual([])
    }
  })
})
