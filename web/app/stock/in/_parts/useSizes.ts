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
  const sizes: Sizes = { ...sizesOf(medicine), ...entered }

  // ===== 1. Each missing size is asked in the first entry that needs it, once =====
  function asksIn(index: number): Exclude<Way, 'unit'>[] {
    const before = entries.slice(0, index).flatMap((one) => missingSizes(one.way, medicine))
    return missingSizes(entries[index].way, medicine).filter((size) => !before.includes(size))
  }

  // ===== 2. An answer =====
  // A carton is answered in packs when it holds packs, and kept in the
  // smallest unit. A new pack size changes the carton with it.
  function setSize(which: Exclude<Way, 'unit'>, size: number | null) {
    const holdsPacks = cartonHolds(medicine) === 'pack'
    if (which === 'carton')
      setEntered({
        ...entered,
        carton: (size && size * (holdsPacks ? (sizes.pack ?? 0) : 1)) || null,
      })
    else if (which === 'pack' && !medicine.per_carton && holdsPacks)
      setEntered({ ...entered, pack: size, carton: null })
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

  return { sizes, asksIn, setSize, remember }
}
