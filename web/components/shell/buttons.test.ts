// Tests for who gets which buttons (request 375).
import { describe, expect, it } from 'vitest'
import { BAR, barFor, menuFor, QUICK, quickFor } from './buttons'

const pharmacy = { kind: 'pharmacy' }
const labels = (list: { label: string }[]) => list.map((one) => one.label)

describe('the bar', () => {
  it('has 4 or 5 different buttons for every role in a pharmacy, Home first', () => {
    for (const role of Object.keys(BAR)) {
      for (const can_admin of [role === 'admin', true]) {
        const bar = barFor({ role, can_admin, place: pharmacy })
        expect(bar.length).toBeGreaterThanOrEqual(4)
        expect(bar.length).toBeLessThanOrEqual(5)
        expect(bar[0].label).toBe('Home')
        expect(new Set(bar).size).toBe(bar.length)
      }
    }
  })
  it('keeps what is not built yet out of the menu', () => {
    for (const role of Object.keys(BAR)) {
      expect(menuFor({ role, can_admin: true, place: pharmacy }).every((one) => one.ready)).toBe(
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
    expect(labels(barFor(admin))).toEqual(['Home', 'Admin'])
  })
})

describe('the menu', () => {
  it('holds Admin for a pharmacist with admin access, and not without it', () => {
    const pharmacist = { role: 'pharmacist', can_admin: true, place: pharmacy }
    expect(labels(menuFor(pharmacist))).toEqual(['Receive stock', 'Sales history', 'Admin'])
    expect(labels(barFor(pharmacist))).not.toContain('Admin')
    expect(labels(menuFor({ ...pharmacist, can_admin: false }))).toEqual([
      'Receive stock',
      'Sales history',
    ])
  })
  it('lets the store keeper sell only with admin access', () => {
    const keeper = { role: 'store_keeper', can_admin: false, place: pharmacy }
    expect(labels(menuFor(keeper))).toEqual([])
    expect(labels(menuFor({ ...keeper, can_admin: true }))).toEqual([
      'Sell',
      'Sales history',
      'Admin',
    ])
  })
  it('gives sales the stock to look at, and never Receive stock', () => {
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
