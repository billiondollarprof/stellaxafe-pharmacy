/*
 * lib/sell/history.ts: the sales already made, the newest first.
 *
 * Why: request 374: a sale "stays in history". A seller sees their own; the
 * admin and the pharmacist see everybody's. The database decides that.
 *
 * Never: change a sale.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MedicineUnit } from '../medicines/medicines'
import { addUp, naira, type SoldAs } from './prices'
import { soldWords, whenWords, type ReceiptOf } from './receipt'
import { PAID_WORDS, type PaidBy } from './sell'
import { HOSPITAL_TIME_ZONE } from '../time/zone'

export type SoldLine = {
  id: number
  sold_as: SoldAs
  count: number
  units: number
  price: number
  amount: number
  medicine: { name: string; strength: string | null; unit: MedicineUnit } | null
  parts: SoldPart[]
}
export type Sale = {
  id: number
  number: number
  paid_by: PaidBy
  total: number
  created_at: string
  sold_by: string
  seller: { full_name: string } | null
  lines: SoldLine[]
  // What came back (request 390).
  returns: ReturnMade[]
  // Changed for another: the return that paid for some of this sale.
  paid_with: { total: number; used: number; given_by: 'cash' | 'transfer' | null } | null
}
export type ReturnMade = {
  id: number
  number: number
  total: number
  created_at: string
  lines: { line_id: number; count: number; parts: SoldPart[] }[]
}
// How many came off, or went back under, one expiry date.
export type SoldPart = { units: number; batch: { expires_on: string | null } | null }

export const PAGE = 50

// A sale kept on the device from before returns has no such list.
export const returnedOf = (sale: Sale) => addUp((sale.returns ?? []).map((one) => one.total))

// "Paracetamol and 2 more"
export function saleTitle(sale: Sale): string {
  const more = sale.lines.length - 1
  return `${sale.lines[0]?.medicine?.name ?? 'A medicine'}${more > 0 ? ` and ${more} more` : ''}`
}
export const saleTime = (when: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: HOSPITAL_TIME_ZONE, timeStyle: 'short' }).format(
    new Date(when),
  )
// "14:05 · Receipt 12 · Cash · Chioma Eze"
export function saleNote(sale: Sale, when: string, withSeller: boolean): string {
  return [
    when,
    `Receipt ${sale.number}`,
    PAID_WORDS[sale.paid_by],
    withSeller && sale.seller?.full_name,
    returnedOf(sale) > 0 && `${naira(returnedOf(sale))} returned`,
  ]
    .filter(Boolean)
    .join(' · ')
}

// ===== The receipt of a sale already made =====
export const lineName = (line: Pick<SoldLine, 'medicine'>) =>
  line.medicine ? `${line.medicine.name} ${line.medicine.strength ?? ''}`.trim() : 'A medicine'

export function receiptOf(sale: Sale, place: string): ReceiptOf {
  const swap = sale.paid_with
  const rest = swap ? addUp([sale.total, -swap.used]) : 0
  return {
    place,
    number: sale.number,
    when: sale.created_at,
    seller: sale.seller?.full_name ?? 'Staff',
    paidBy: sale.paid_by,
    total: sale.total,
    lines: sale.lines.map((line) => ({
      key: line.id,
      name: lineName(line),
      what: soldWords(
        { way: line.sold_as, count: line.count, price: line.price },
        line.medicine ?? { unit: 'piece' },
      ),
      amount: line.amount,
    })),
    after: [
      ...(swap ? changeLines(sale.total, swap.total, sale.paid_by, swap.given_by) : []),
      ...(sale.returns ?? []).map((one) => ({
        words: `Returned ${whenWords(one.created_at)}`,
        amount: -one.total,
      })),
    ],
    // Nothing was paid on top of what came back.
    foot: swap && rest === 0 ? `Sold by ${sale.seller?.full_name ?? 'Staff'}` : undefined,
  }
}

// A medicine changed for another: what came back, and who paid the rest.
export function changeLines(
  total: number,
  back: number,
  paidBy: PaidBy,
  givenBy: 'cash' | 'transfer' | null,
): { words: string; amount: number }[] {
  const due = addUp([total, -back])
  return [
    { words: 'Returned medicine', amount: -back },
    ...(due > 0 ? [{ words: `Paid, ${paidBy === 'pos' ? 'POS' : paidBy}`, amount: due }] : []),
    ...(due < 0 && givenBy ? [{ words: `Given back, ${givenBy}`, amount: -due }] : []),
  ]
}

export async function loadSales(
  client: SupabaseClient,
  before?: number,
  most = PAGE,
  // Only the ones sold since then.
  since?: Date,
): Promise<Sale[]> {
  let asked = client.from('sales').select(
    `id, number, paid_by, total, created_at, sold_by, seller:staff!sales_sold_by_fkey(full_name),
      lines:sale_lines(id, sold_as, count, units, price, amount, medicine:medicines(name, strength, unit),
        parts:sale_parts(units, batch:stock_batches(expires_on))),
      returns:returns!returns_sale_id_fkey(id, number, total, created_at,
        lines:return_lines(line_id, count, parts:return_parts(units, batch:stock_batches(expires_on)))),
      paid_with:returns!returns_new_sale_id_fkey(total, used, given_by)`.replace(/\s+/g, ' '),
  )
  if (before) asked = asked.lt('number', before)
  if (since) asked = asked.gte('created_at', since.toISOString())
  const { data, error } = await asked.order('number', { ascending: false }).limit(most)
  if (error) throw new Error('The sales could not be read.')
  return (data ?? []) as unknown as Sale[]
}
