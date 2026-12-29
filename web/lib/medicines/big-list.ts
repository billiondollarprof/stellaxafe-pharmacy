/*
 * lib/medicines/big-list.ts: the big list every pharmacy searches, over 9,000
 * medicines and supplies, and putting one on the pharmacy's own list.
 *
 * Why: Anthony, 2026-12-29 (request 374): "they have no need of entering the
 * name, because our system has most of the medicine that people buy." The
 * lines come from NAFDAC's public register (ops/medicine_catalogue.py).
 *
 * Never: load the whole big list. The database answers the 40 nearest.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MedicineKind, MedicineUnit } from './medicines'

export type BigListLine = {
  id: number
  name: string
  ingredient: string | null
  strength: string | null
  unit: MedicineUnit
  kind: MedicineKind
  per_card: number | null
  per_pack: number | null
  prescription_only: boolean
}

// Fewer letters than this would answer half the list.
export const LEAST_LETTERS = 2

export async function searchBigList(
  client: SupabaseClient,
  typed: string,
  kind: MedicineKind,
): Promise<BigListLine[]> {
  const words = typed.trim()
  if (words.length < LEAST_LETTERS) return []
  const { data, error } = await client.rpc('search_catalogue', { words, want_kind: kind })
  if (error) throw new Error('The big list could not be read.')
  return (data ?? []) as BigListLine[]
}

// Answers the line's own number on the pharmacy's list, the old one if it was
// there already.
export async function addFromBigList(
  client: SupabaseClient,
  id: number,
): Promise<{ id: number } | { problem: string }> {
  const { data, error } = await client.rpc('add_from_catalogue', { catalogue_id: id })
  if (error) return { problem: 'It could not be added. Check the internet and try again.' }
  return { id: Number(data) }
}
