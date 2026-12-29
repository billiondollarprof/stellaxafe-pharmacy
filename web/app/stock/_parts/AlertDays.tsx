/*
 * app/stock/_parts/AlertDays.tsx: how long before the expiry date the app
 * says so. The admin picks, for the whole pharmacy.
 *
 * Why: request 374 (Anthony, 2026-12-29). 90 days until somebody changes it.
 *
 * Never: show a choice as saved before the database took it.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './stock.module.css'
import { ALERT_CHOICES, saveAlertDays } from '@/lib/stock/stock'

export default function AlertDays({
  client,
  placeId,
  days,
  onSaved,
}: {
  client: SupabaseClient
  placeId: number
  days: number
  onSaved: (days: number) => void
}) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function pick(choice: number) {
    setBusy(true)
    const failed = await saveAlertDays(client, placeId, choice)
    setBusy(false)
    setProblem(failed)
    if (!failed) onSaved(choice)
  }

  return (
    <div className={styles.field} role="group" aria-label="Alert before the expiry date">
      <span className={styles.label}>Alert how many days before</span>
      <div className={styles.chips}>
        {ALERT_CHOICES.map((choice) => (
          <button
            key={choice}
            type="button"
            className={styles.chip}
            aria-pressed={choice === days}
            disabled={busy}
            onClick={() => void pick(choice)}
          >
            {choice}
          </button>
        ))}
      </div>
      {problem ? <p className={styles.error}>{problem}</p> : null}
    </div>
  )
}
