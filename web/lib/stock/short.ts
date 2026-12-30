/*
 * lib/stock/short.ts: medicines sold with no internet that the store did not
 * have, still to be checked.
 *
 * Why: request 389 (Anthony, 2026-12-30): "when the two people sold the last
 * drug, it should show that this thing is short, and they should check for it."
 *
 * Never: decide who sees it. The database shows it only to whoever restocks.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { StockMedicine } from './stock'

export type Short = {
  medicine: StockMedicine
  dates: { expires_on: string | null; units: number }[]
  units: number
}

type Row = { units: number; expires_on: string | null; medicine: StockMedicine | null }

export function groupShort(rows: Row[]): Short[] {
  const all = new Map<number, Short>()
  for (const { units, expires_on, medicine } of rows) {
    if (!medicine) continue
    const one = all.get(medicine.id) ?? { medicine, dates: [], units: 0 }
    const same = one.dates.find((each) => each.expires_on === expires_on)
    if (same) same.units += units
    else one.dates.push({ expires_on, units })
    one.units += units
    all.set(medicine.id, one)
  }
  return [...all.values()].sort((a, b) => a.medicine.name.localeCompare(b.medicine.name))
}

export async function loadShort(client: SupabaseClient): Promise<Short[] | null> {
  const { data, error } = await client
    .from('stock_short')
    .select(
      'units, expires_on, medicine:medicines(id, name, strength, unit, kind, per_card, per_pack)',
    )
    .is('checked_at', null)
    .order('id')
    .limit(500)
  return error ? null : groupShort((data ?? []) as unknown as Row[])
}

// Null when it was saved, or the words to show.
export async function shortChecked(client: SupabaseClient, id: number): Promise<string | null> {
  const { error } = await client.rpc('short_checked', { med_id: id })
  return error ? 'It was not saved. Check the internet and try again.' : null
}
