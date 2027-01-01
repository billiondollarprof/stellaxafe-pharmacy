/*
 * components/shell/buttons.ts: which buttons each role gets, and where: the
 * bar (bottom on a phone, left on a computer), the four big ones on Home,
 * and the menu behind the three lines.
 *
 * Why: Anthony, 2026-12-29 (request 375): "I should never see more than 5
 * buttons at the bottom bar or sidebar... the quick 4 buttons... always must
 * be the quick button that the person for that role needs, always... the
 * buttons that are not used always are hidden behind the hamburger menu."
 *
 * And 2026-12-30 (request 387): the four on Home are "the most useful and most
 * necessary buttons", the bar holds the next ones, and the rest waits behind the
 * three lines. The same button in two places is fine.
 *
 * A person is their role first: a pharmacist with admin access gets the
 * pharmacist's buttons, and Staff waits in the menu.
 *
 * And the same day: the bar "does not have anything less than four... so that
 * bottom doesn't look empty". So the bar shows the role's whole list. A part
 * that is not built yet says so when it is tapped.
 *
 * Never: fewer than 4 or more than 5 in a pharmacy's bar, Home included, or a
 * button in the menu that does not work yet. buttons.test.ts checks both.
 */
import { rightsOf, type Rights } from '../../lib/auth/rights'
import { hasPart, type Part } from '../../lib/setup/kinds'

// ===== 1. Every button of the app =====
// `ready` turns true when that part is built: the button then opens it, joins
// the menu by itself, and loses its "Soon" on Home.
export type Button = {
  href: string
  icon: string
  label: string
  colour: string
  ready: boolean
  part?: Part
  adminOnly?: boolean
  // Only for who sells, or who receives stock (request 387).
  needs?: 'sell' | 'restock'
}

const HOME: Button = { href: '/', icon: 'home', label: 'Home', colour: '#1976d2', ready: true }
const SELL: Button = {
  href: '/sell/',
  icon: 'cart',
  label: 'Sell',
  colour: '#1976d2',
  ready: true,
  part: 'medicines',
  needs: 'sell',
}
const MEDICINES: Button = {
  href: '/medicines/',
  icon: 'pill',
  label: 'Medicines',
  colour: '#00897b',
  ready: true,
  part: 'medicines',
}
const STOCK: Button = {
  href: '/stock/',
  icon: 'box',
  label: 'Stock',
  colour: '#7e57c2',
  ready: true,
  part: 'medicines',
}
const STOCK_IN: Button = {
  href: '/stock/in/',
  icon: 'download',
  label: 'Receive stock',
  colour: '#fb8c00',
  ready: true,
  part: 'medicines',
  needs: 'restock',
}
const ORDERS: Button = {
  href: '/orders/',
  icon: 'truck',
  label: 'Orders',
  colour: '#1976d2',
  ready: false,
  part: 'medicines',
  needs: 'restock',
}
const HISTORY: Button = {
  href: '/history/',
  icon: 'clock',
  label: 'Sales history',
  colour: '#7e57c2',
  ready: true,
  part: 'medicines',
}
const RETURNS: Button = {
  href: '/returns/',
  icon: 'refresh',
  label: 'Returns',
  colour: '#fb8c00',
  ready: true,
  part: 'medicines',
}
const REPORTS: Button = {
  href: '/reports/',
  icon: 'chart',
  label: 'Reports',
  colour: '#fb8c00',
  ready: false,
  part: 'medicines',
}
const STAFF: Button = {
  href: '/admin/',
  icon: 'shield',
  label: 'Admin',
  colour: '#546e7a',
  ready: true,
  adminOnly: true,
}
const INVITE: Button = {
  ...STAFF,
  href: '/admin/?tab=invite',
  icon: 'users',
  label: 'Invite staff',
}

// Everything a person can reach. What is not in their bar goes in the menu.
const ALL = [SELL, MEDICINES, STOCK, STOCK_IN, ORDERS, HISTORY, RETURNS, REPORTS, STAFF]

// ===== 2. The bar for each role: 4 or 5 =====
export const BAR: Record<string, Button[]> = {
  owner: [HOME, SELL, STOCK, ORDERS, STAFF],
  admin: [HOME, STOCK, MEDICINES, HISTORY, STAFF],
  pharmacist: [HOME, SELL, MEDICINES, STOCK, ORDERS],
  sales: [HOME, SELL, MEDICINES, HISTORY],
  store_keeper: [HOME, STOCK, STOCK_IN, ORDERS, MEDICINES],
}

// ===== 3. The four on Home: what that role does all day =====
export const QUICK: Record<string, Button[]> = {
  owner: [SELL, STOCK_IN, MEDICINES, HISTORY],
  admin: [STOCK_IN, MEDICINES, STOCK, INVITE],
  pharmacist: [SELL, MEDICINES, STOCK, STOCK_IN],
  sales: [SELL, MEDICINES, HISTORY, RETURNS],
  store_keeper: [ORDERS, MEDICINES, STOCK, STOCK_IN],
}

// ===== 4. What this person sees =====
type Person = {
  role: string
  can_admin: boolean
  rights?: Rights
  place?: { kind: string } | null
}

// A place without medicines (a laboratory) has no selling or stock, and only
// somebody with admin access has Admin. The database refuses the rest too.
function allowed(person: Person, button: Button): boolean {
  const rights = rightsOf(person)
  if (button.part && !hasPart(person.place?.kind, button.part)) return false
  if (button.adminOnly && !person.can_admin) return false
  if (button.needs && !rights[button.needs]) return false
  // Sales history: who sells sees their own, admin access sees everybody's.
  if (button === HISTORY) return rights.sell || person.can_admin
  // Returns (390): who sells, the store owner, or the admin when the place has
  // none. The last two are exactly who may make a store owner.
  if (button === RETURNS) return rights.sell || rights.make_owner
  return true
}

export function barFor(person: Person): Button[] {
  return (BAR[person.role] ?? BAR.sales).filter((one) => allowed(person, one))
}

export function menuFor(person: Person): Button[] {
  const bar = barFor(person)
  return ALL.filter((one) => one.ready && allowed(person, one) && !bar.includes(one))
}

export function quickFor(person: Person): Button[] {
  // A pharmacist who does not receive stock works as sales does.
  const role = person.role === 'pharmacist' && !rightsOf(person).restock ? 'sales' : person.role
  const mine = (QUICK[role] ?? QUICK.sales).filter((one) => allowed(person, one))
  // Until a place's own part is built, its admin can still invite people.
  return mine.length === 0 && person.can_admin ? [INVITE] : mine
}
