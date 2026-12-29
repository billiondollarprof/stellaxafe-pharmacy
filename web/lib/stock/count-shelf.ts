/*
 * lib/stock/count-shelf.ts: counting the shelf, correcting a wrong number and
 * taking expired stock off, and the record of who changed what.
 *
 * Why: Anthony, 2026-12-29 (request 374): stock is counted against the system,
 * and somebody answers for what is missing. So each change keeps what it was,
 * what it is now, why, who and when.
 *
 * Never: decide who may change a number. The database does, every time.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { countWords, daysLeft, type Batch, type StockMedicine } from './stock'

// ===== 1. Shapes =====
export type Change = { expires_on: string | null; was: number; now_is: number }
export type PastChange = Change & { id: number; reason: string; created_at: string; who: string }

export const EXPIRED = 'Expired'
export const REASONS = ['Counted the shelf', 'Typed wrong before', 'Damaged or broken']

// ===== 2. A number in packs and what is over, and back =====
export type InPacks = { packs: number; over: number }

export function splitCount(count: number, packSize: number | null): InPacks {
  if (!packSize || packSize < 2) return { packs: 0, over: count }
  return { packs: Math.floor(count / packSize), over: count % packSize }
}

export function joinCount(parts: InPacks, packSize: number | null): number {
  return parts.packs * (packSize && packSize > 1 ? packSize : 0) + parts.over
}

// "1 pack fewer", "20 capsules more", or "The same".
export function differenceWords(change: Change, medicine: StockMedicine): string {
  const more = change.now_is - change.was
  if (more === 0) return 'The same'
  return `${countWords(Math.abs(more), medicine)} ${more > 0 ? 'more' : 'fewer'}`
}

export function expiredOf(batches: Batch[], today?: string): Batch[] {
  return batches.filter((one) => one.expires_on && daysLeft(one.expires_on, today) < 0)
}

// ===== 3. Saving =====
// Null when it was saved, or the words to show.
export async function setStock(
  client: SupabaseClient,
  medicineId: number,
  lines: Change[],
  why: string,
): Promise<string | null> {
  const { error } = await client.rpc('set_stock', { med_id: medicineId, lines, why })
  if (!error) return null
  const words = error.message ?? ''
  if (words.includes('has changed'))
    return 'Somebody changed this number while you were counting. Go back, open it again and check.'
  if (words.includes('moment ago')) return 'This was already saved a moment ago.'
  if (words.includes('Only the admin'))
    return 'Only the admin, the pharmacist or the store keeper can do this.'
  if (words.includes('not expired')) return 'That one has not expired yet. Pick another reason.'
  if (words.includes('already expired')) return 'The date you added has already passed.'
  return 'It could not be saved. Check the internet and try again.'
}

// ===== 4. The record =====
export async function loadChanges(
  client: SupabaseClient,
  medicineId: number,
): Promise<PastChange[]> {
  const { data, error } = await client
    .from('stock_changes')
    .select('id, expires_on, was, now_is, reason, created_at, person:staff(full_name)')
    .eq('medicine_id', medicineId)
    .order('id', { ascending: false })
    .limit(10)
  if (error) throw new Error('The record could not be read.')
  return ((data ?? []) as unknown as (PastChange & { person: { full_name: string } | null })[]).map(
    ({ person, ...one }) => ({ ...one, who: person?.full_name ?? '' }),
  )
}

// The usual reasons, then the ones people here have typed, newest first, so
// what was typed once is one tap for everybody.
export async function loadReasons(client: SupabaseClient): Promise<string[]> {
  const { data } = await client
    .from('stock_changes')
    .select('reason')
    .not('reason', 'in', `(${[...REASONS, EXPIRED].map((one) => `"${one}"`).join(',')})`)
    .order('id', { ascending: false })
    .limit(200)
  return joinReasons((data ?? []).map((one) => one.reason as string))
}

// Each reason once, whatever its letter case. "Expired" has its own button.
export function joinReasons(typed: string[]): string[] {
  const all = [...REASONS]
  for (const one of typed) {
    const known = [...all, EXPIRED].some((each) => each.toLowerCase() === one.toLowerCase())
    if (!known) all.push(one)
  }
  return all
}
