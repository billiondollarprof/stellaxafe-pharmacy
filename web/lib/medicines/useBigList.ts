/*
 * lib/medicines/useBigList.ts: what the big list has for the letters typed,
 * asked a moment after the typing stops. Used by Medicines and Stock in.
 *
 * Never: show an old answer for new letters. A slow answer that arrives
 * after more typing is dropped.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LEAST_LETTERS, searchBigList, type BigListLine } from './big-list'
import type { MedicineKind } from './medicines'

// lines: null while there is no answer yet, or too few letters.
export function useBigList(
  client: SupabaseClient,
  typed: string,
  kind: MedicineKind,
): { lines: BigListLine[] | null; problem: string | null } {
  const [answer, setAnswer] = useState<{ asked: string; lines: BigListLine[] | null } | null>(null)
  const asked = `${kind}:${typed.trim().toLowerCase()}`
  const long = typed.trim().length >= LEAST_LETTERS

  useEffect(() => {
    if (!long) return
    let current = true
    const timer = window.setTimeout(async () => {
      let lines: BigListLine[] | null = null
      try {
        lines = await searchBigList(client, typed, kind)
      } catch {
        // No lines means it could not be read.
      }
      if (current) setAnswer({ asked, lines })
    }, 250)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [client, typed, kind, asked, long])

  if (!long || answer?.asked !== asked) return { lines: null, problem: null }
  return {
    lines: answer.lines,
    problem: answer.lines ? null : 'The big list could not be read. Check the internet.',
  }
}
