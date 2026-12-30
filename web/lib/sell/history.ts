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
import type { SoldAs } from './prices'
import { PAID_WORDS, type PaidBy } from './sell'
import { HOSPITAL_TIME_ZONE } from '../time/zone'

export type SoldLine = {
  id: number
  sold_as: SoldAs
  count: number
  price: number
  amount: number
  medicine: { name: string; strength: string | null; unit: MedicineUnit } | null
}
export type Sale = {
  id: number
  number: number
  paid_by: PaidBy
  total: number
  created_at: string
  seller: { full_name: string } | null
  lines: SoldLine[]
}

export const PAGE = 50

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
  ]
    .filter(Boolean)
    .join(' · ')
}

export async function loadSales(
  client: SupabaseClient,
  before?: number,
  most = PAGE,
): Promise<Sale[]> {
  let asked = client
    .from('sales')
    .select(
      'id, number, paid_by, total, created_at, seller:staff(full_name), lines:sale_lines(id, sold_as, count, price, amount, medicine:medicines(name, strength, unit))',
    )
  if (before) asked = asked.lt('number', before)
  const { data, error } = await asked.order('number', { ascending: false }).limit(most)
  if (error) throw new Error('The sales could not be read.')
  return (data ?? []) as unknown as Sale[]
}
