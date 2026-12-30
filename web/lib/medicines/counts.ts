/*
 * lib/medicines/counts.ts: the numbers on Home: how many medicines are in the
 * store, how many are close to expiry or past it, how many wait for a confirm.
 *
 * Why: request 374 (Anthony, 2026-12-29): "when the medicine is about
 * expiring, the system usually alerts". Home is what everybody sees first.
 *
 * Never: answer with half the counts. If one fails, the old ones stay.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadShort } from '../stock/short'
import { expiryState, loadStock, readAlertDays, type InStore } from '../stock/stock'

export type HomeCounts = {
  inStore: number
  close: number
  expired: number
  listed: number
  waiting: number
  // Sold with no internet and not there: to be counted (request 389).
  short: number
}

// Each medicine counts once, by its nearest date.
export function countStore(store: InStore[], alertDays: number, today?: string) {
  const states = store.map((one) => expiryState(one.batches[0].expires_on, alertDays, today))
  return {
    inStore: store.length,
    close: states.filter((state) => state === 'close').length,
    expired: states.filter((state) => state === 'expired').length,
  }
}

export async function countHome(client: SupabaseClient): Promise<HomeCounts | null> {
  // Lines on the list now. head: true means "the number only, no rows".
  const active = () =>
    client.from('medicines').select('id', { count: 'exact', head: true }).eq('is_active', true)
  try {
    const [store, alertDays, listed, waiting, short] = await Promise.all([
      loadStock(client),
      readAlertDays(client),
      active(),
      active().eq('status', 'pending'),
      loadShort(client),
    ])
    if (listed.error || waiting.error || listed.count === null || waiting.count === null)
      return null
    return {
      ...countStore(store, alertDays),
      listed: listed.count,
      waiting: waiting.count,
      short: short?.length ?? 0,
    }
  } catch {
    return null
  }
}
