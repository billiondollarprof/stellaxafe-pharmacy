/*
 * app/stock/_parts/TakeOff.tsx: the window that takes expired stock off.
 *
 * Why: request 374 (2026-12-29): what has expired must not be counted as in
 * the store. It is taken off the shelf by hand first, then here.
 *
 * Never: delete it. The record keeps how many there were and who took it off.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './stock.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { EXPIRED, expiredOf, setStock } from '@/lib/stock/count-shelf'
import { countWords, expiryWords, type InStore } from '@/lib/stock/stock'

export default function TakeOff({
  client,
  one,
  onClose,
  onDone,
}: {
  client: SupabaseClient
  one: InStore
  onClose: () => void
  onDone: (words: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const expired = expiredOf(one.batches)
  const title = `${one.medicine.name} ${one.medicine.strength ?? ''}`.trim()
  const total = expired.reduce((sum, batch) => sum + batch.remaining, 0)

  async function takeOff() {
    setBusy(true)
    setProblem(null)
    const failed = await setStock(
      client,
      one.medicine.id,
      expired.map((batch) => ({ expires_on: batch.expires_on, was: batch.remaining, now_is: 0 })),
      EXPIRED,
    )
    setBusy(false)
    if (failed) setProblem(failed)
    else onDone(`${title}: ${countWords(total, one.medicine)} taken off the store.`)
  }

  return (
    <FloatingWindow
      title={`Take expired ${title} off?`}
      why="Take it off the shelf first. The app then stops counting it as in the store."
      onClose={() => (busy ? undefined : onClose())}
    >
      <ul className={`${styles.dates} ${styles.check}`}>
        {expired.map((batch) => (
          <li key={batch.expires_on}>
            <span>{expiryWords(batch.expires_on)}</span>
            <span>{countWords(batch.remaining, one.medicine)}</span>
          </li>
        ))}
      </ul>
      {problem ? <p className={windowStyles.problem}>{problem}</p> : null}
      <div className={windowStyles.buttons}>
        <button type="button" className={windowStyles.button} disabled={busy} onClick={onClose}>
          Go back
        </button>
        <button
          type="button"
          className={`${windowStyles.button} ${windowStyles.danger}`}
          disabled={busy}
          onClick={() => void takeOff()}
        >
          {busy ? 'Saving…' : 'Take it off'}
        </button>
      </div>
    </FloatingWindow>
  )
}
