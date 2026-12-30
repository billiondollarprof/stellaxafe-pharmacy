/*
 * lib/stock/kept.ts: the store's list kept on this device, so Sell opens at
 * once and works with no internet.
 *
 * Why: request 389 (Anthony, 2026-12-30): "all the drugs they have in the
 * store... all of them loads immediately. They don't have to wait."
 *
 * The list never knows about sales still waiting on this device, so they are
 * taken off it here before it is shown.
 *
 * Never: change the stock here. The database does, when the sale arrives.
 */
import { boxDrop, boxGet, boxPut } from '../offline/box'
import type { SentLine } from '../sell/sell'
import type { InStore } from './stock'

export type KeptStore = { store: InStore[]; at: number }
const nameOf = (staffId: string) => `store-${staffId}`

export const readKept = (staffId: string) => boxGet<KeptStore>(nameOf(staffId))
export const keepStore = (staffId: string, store: InStore[]) =>
  boxPut(nameOf(staffId), { store, at: Date.now() } satisfies KeptStore)
export const dropKept = (staffId: string) => boxDrop(nameOf(staffId))

// What is left once the sales waiting to be sent are taken off.
export function lessWaiting(store: InStore[], sales: { lines: SentLine[] }[]): InStore[] {
  const gone = new Map<string, number>()
  for (const line of sales.flatMap((sale) => sale.lines))
    for (const one of line.take) {
      const which = `${line.medicine_id} ${one.expires_on}`
      gone.set(which, (gone.get(which) ?? 0) + one.units)
    }
  if (gone.size === 0) return store
  return store
    .map((one) => {
      const batches = one.batches
        .map((batch) => ({
          ...batch,
          remaining: batch.remaining - (gone.get(`${one.medicine.id} ${batch.expires_on}`) ?? 0),
        }))
        .filter((batch) => batch.remaining > 0)
      return { ...one, batches, total: batches.reduce((sum, each) => sum + each.remaining, 0) }
    })
    .filter((one) => one.total > 0)
}
