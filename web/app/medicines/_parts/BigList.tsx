/*
 * app/medicines/_parts/BigList.tsx: what the big list has for the letters
 * typed, under the pharmacy's own medicines. One tap adds a line.
 *
 * Why: request 374 (Anthony, 2026-12-29): nobody should type a medicine's
 * name. Only what is not on the own list yet shows here.
 *
 * Never: show an old answer for new letters. A slow answer that arrives
 * after more typing is dropped.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './medicines.module.css'
import {
  addFromBigList,
  LEAST_LETTERS,
  searchBigList,
  type BigListLine,
} from '@/lib/medicines/big-list'
import { type MedicineKind, unitWord } from '@/lib/medicines/medicines'

// "500 mg · tablet · 10 a card". What is not known is left out.
function packWords(line: BigListLine): string {
  const parts = [unitWord(line.unit)]
  if (line.strength) parts.unshift(line.strength)
  if (line.per_card) parts.push(`${line.per_card} a card`)
  if (line.per_pack) parts.push(`${line.per_pack} a pack`)
  return parts.join(' · ')
}

export default function BigList({
  client,
  typed,
  kind,
  onAdded,
}: {
  client: SupabaseClient
  typed: string
  kind: MedicineKind
  onAdded: (name: string) => void
}) {
  const [answer, setAnswer] = useState<{ asked: string; lines: BigListLine[] } | null>(null)
  const [adding, setAdding] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const asked = `${kind}:${typed.trim().toLowerCase()}`
  const long = typed.trim().length >= LEAST_LETTERS

  // ===== 1. Ask a moment after the typing stops =====
  useEffect(() => {
    if (!long) return
    let current = true
    const timer = window.setTimeout(async () => {
      try {
        const lines = await searchBigList(client, typed, kind)
        if (!current) return
        setAnswer({ asked, lines })
        setProblem(null)
      } catch {
        if (current) setProblem('The big list could not be read. Check the internet.')
      }
    }, 250)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [client, typed, kind, asked, long])

  // ===== 2. One tap puts it on the own list =====
  async function add(line: BigListLine) {
    setAdding(line.id)
    const failed = await addFromBigList(client, line.id)
    setAdding(null)
    if (failed) setProblem(failed)
    else onAdded(line.name)
  }

  if (!long) return null
  const lines = answer?.asked === asked ? answer.lines : null
  if (!problem && (!lines || lines.length === 0)) return null

  // ===== 3. The lines =====
  return (
    <div className={styles.card}>
      <h3>Add from the big list</h3>
      {problem ? <p className={styles.error}>{problem}</p> : null}
      {(lines ?? []).map((line) => (
        <div key={line.id} className={styles.line}>
          <span className={styles.lineText}>
            <b>{line.name}</b>
            <br />
            {packWords(line)}
            {line.ingredient && line.ingredient.toLowerCase() !== line.name.toLowerCase() ? (
              <small className={styles.inside}>{line.ingredient}</small>
            ) : null}
            {line.prescription_only ? (
              <small className={styles.prescription}>Prescription only</small>
            ) : null}
          </span>
          <button
            type="button"
            className={`${styles.button} ${styles.small} ${styles.primary}`}
            aria-label={`Add ${line.name} ${line.strength ?? ''}`.trim()}
            disabled={adding !== null}
            onClick={() => void add(line)}
          >
            Add
          </button>
        </div>
      ))}
    </div>
  )
}
