/*
 * app/stock/in/_parts/useSizes.ts: the card, pack and carton sizes while a
 * form is open: what is known, which to ask for, and keeping the answers.
 *
 * Why: Anthony, 2026-12-29 (request 380): a size "asked once and remembers".
 * Receive stock and Count or correct ask the same way.
 *
 * Never: stop a save because a size could not be remembered.
 */
import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Entry } from './ExpiryEntry'
import {
  cartonHolds,
  missingSizes,
  rememberSizes,
  sizesOf,
  type Sizes,
  type Way,
} from '@/lib/stock/count-in'
import type { StockMedicine } from '@/lib/stock/stock'

export function useSizes(medicine: StockMedicine, entries: Entry[]) {
  // What is known about its card, pack and carton, and over it what is entered
  // here. The list can come back fresher while this is open, so it is not copied.
  const [entered, setEntered] = useState<Partial<Sizes>>({})
  // How many packs are in a carton, kept as it was answered: it can be picked
  // before the size of a pack, and the pack can still change after it.
  const [packsInCarton, setPacksInCarton] = useState<number | null>(null)
  const sizes: Sizes = { ...sizesOf(medicine), ...entered }
  if (packsInCarton) sizes.carton = sizes.pack ? packsInCarton * sizes.pack : null

  // ===== 1. Each missing size is asked in the first entry that needs it, once =====
  function asksIn(index: number): Exclude<Way, 'unit'>[] {
    const before = entries.slice(0, index).flatMap((one) => missingSizes(one.way, medicine))
    return missingSizes(entries[index].way, medicine).filter((size) => !before.includes(size))
  }

  // ===== 2. An answer =====
  // A carton is answered in packs when it holds packs.
  function setSize(which: Exclude<Way, 'unit'>, size: number | null) {
    if (which === 'carton' && cartonHolds(medicine) === 'pack') setPacksInCarton(size)
    else setEntered({ ...entered, [which]: size })
  }

  // ===== 3. Remember only what these entries asked for =====
  async function remember(client: SupabaseClient, medicineId: number) {
    const asked = new Set(entries.flatMap((one) => missingSizes(one.way, medicine)))
    if (asked.size > 0)
      await rememberSizes(
        client,
        medicineId,
        Object.fromEntries([...asked].map((which) => [which, sizes[which]])),
      )
  }

  return { sizes, packsInCarton, asksIn, setSize, remember }
}
