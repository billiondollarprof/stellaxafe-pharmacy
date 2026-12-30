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
import type { PaidBy } from './sell'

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

export async function loadSales(client: SupabaseClient, before?: number): Promise<Sale[]> {
  let asked = client
    .from('sales')
    .select(
      'id, number, paid_by, total, created_at, seller:staff(full_name), lines:sale_lines(id, sold_as, count, price, amount, medicine:medicines(name, strength, unit))',
    )
  if (before) asked = asked.lt('number', before)
  const { data, error } = await asked.order('number', { ascending: false }).limit(PAGE)
  if (error) throw new Error('The sales could not be read.')
  return (data ?? []) as unknown as Sale[]
}
