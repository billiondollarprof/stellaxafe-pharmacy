/*
 * app/medicines/_parts/BigList.tsx: what the big list has for the letters
 * typed, under the pharmacy's own medicines. One tap puts a line on the own
 * list and goes on to its expiry date, which is what puts it in the store.
 *
 * Why: request 374 (Anthony, 2026-12-29): nobody should type a medicine's
 * name. Only what is not on the own list yet shows here.
 *
 * Never: say something is in the store. Only Stock in does that.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './medicines.module.css'
import { addFromBigList, type BigListLine } from '@/lib/medicines/big-list'
import { type MedicineKind, unitWord } from '@/lib/medicines/medicines'
import { useBigList } from '@/lib/medicines/useBigList'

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
  toStore,
  onAdded,
}: {
  client: SupabaseClient
  typed: string
  kind: MedicineKind
  // Sales have no Stock in, so for them the button only adds it to the list.
  toStore: boolean
  onAdded: (name: string, id: number) => void
}) {
  const { lines, problem: notRead } = useBigList(client, typed, kind)
  const [adding, setAdding] = useState<number | null>(null)
  const [notAdded, setNotAdded] = useState<string | null>(null)
  const problem = notAdded ?? notRead

  // ===== 1. One tap puts it on the own list =====
  async function add(line: BigListLine) {
    setAdding(line.id)
    const answer = await addFromBigList(client, line.id)
    setAdding(null)
    if ('problem' in answer) setNotAdded(answer.problem)
    else onAdded(line.name, answer.id)
  }

  if (!problem && (!lines || lines.length === 0)) return null

  // ===== 2. The lines =====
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
            aria-label={
              `Add ${line.name} ${line.strength ?? ''}`.trim() + (toStore ? ' to store' : '')
            }
            disabled={adding !== null}
            onClick={() => void add(line)}
          >
            {toStore ? 'Add to store' : 'Add'}
          </button>
        </div>
      ))}
    </div>
  )
}
