// Tests for who gets which buttons (requests 375 and 387).
import { describe, expect, it } from 'vitest'
import { NO_RIGHTS } from '../../lib/auth/rights'
import { BAR, barFor, menuFor, QUICK, quickFor } from './buttons'

const pharmacy = { kind: 'pharmacy' }
const labels = (list: { label: string }[]) => list.map((one) => one.label)
const person = (role: string, sell: boolean, restock: boolean, can_admin = false) => ({
  role,
  can_admin,
  place: pharmacy,
  rights: { ...NO_RIGHTS, sell, restock },
})

// Everybody a pharmacy can have, with what the database lets them do.
const EVERYBODY = {
  owner: person('owner', true, true, true),
  admin: person('admin', false, true, true),
  'pharmacist, no owner': person('pharmacist', true, true),
  'pharmacist, no owner, admin access': person('pharmacist', true, true, true),
  'pharmacist under an owner': person('pharmacist', true, false),
  sales: person('sales', true, false),
  'sales with admin access': person('sales', true, false, true),
  'store keeper': person('store_keeper', false, true),
  'store keeper with admin access': person('store_keeper', false, true, true),
}

describe.each(Object.entries(EVERYBODY))('%s', (_, one) => {
  const everything = [...barFor(one), ...quickFor(one), ...menuFor(one)]
  it('has 4 or 5 different buttons in the bar, Home first', () => {
    const bar = barFor(one)
    expect(bar.length).toBeGreaterThanOrEqual(4)
    expect(bar.length).toBeLessThanOrEqual(5)
    expect(bar[0].label).toBe('Home')
    expect(new Set(bar).size).toBe(bar.length)
  })
  it('has exactly 4 on Home, in 4 colours', () => {
    expect(quickFor(one)).toHaveLength(4)
    expect(new Set(quickFor(one).map((each) => each.colour)).size).toBe(4)
  })
  it('sees Sell and Receive stock only when the database lets them', () => {
    expect(labels(everything).includes('Sell')).toBe(one.rights.sell)
    expect(labels(everything).includes('Receive stock')).toBe(one.rights.restock)
    expect(labels(everything).includes('Admin')).toBe(one.can_admin)
  })
  it('has a menu with nothing unfinished, and nothing that is in the bar', () => {
    expect(menuFor(one).every((each) => each.ready)).toBe(true)
    expect(menuFor(one).filter((each) => barFor(one).includes(each))).toEqual([])
  })
})

describe('the lists', () => {
  it('cover the same roles', () => {
    expect(Object.keys(QUICK)).toEqual(Object.keys(BAR))
  })
  it('give the store owner what they use most', () => {
    expect(labels(quickFor(EVERYBODY.owner))).toEqual([
      'Sell',
      'Receive stock',
      'Medicines',
      'Sales history',
    ])
    expect(labels(barFor(EVERYBODY.owner))).toEqual(['Home', 'Sell', 'Stock', 'Orders', 'Admin'])
  })
  it('keep Admin in the menu for a pharmacist with admin access', () => {
    expect(labels(menuFor(EVERYBODY['pharmacist, no owner, admin access']))).toEqual([
      'Receive stock',
      'Sales history',
      'Returns',
      'Admin',
    ])
  })
  it('give a place with no medicines only Invite staff', () => {
    const admin = { ...EVERYBODY.admin, place: { kind: 'laboratory' } }
    expect(labels(quickFor(admin))).toEqual(['Invite staff'])
    expect(labels(barFor(admin))).toEqual(['Home', 'Admin'])
  })
  it('offer nothing to sell or stock before the database has answered', () => {
    const waiting = { role: 'owner', can_admin: true, place: pharmacy }
    expect(labels(quickFor(waiting))).not.toContain('Sell')
  })
})
