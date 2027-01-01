/*
 * app/admin/_parts/ReturnTime.tsx: how long after a sale this place takes a
 * medicine back.
 *
 * Why: request 390 (Anthony, 2026-12-31): 24 hours, and each place may choose
 * a shorter time, or none.
 *
 * Never: show a choice as saved before the database took it.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './admin.module.css'
import pickStyles from '@/components/options/QuickPick.module.css'
import Icon from '@/components/shell/Icon'
import { readReturnTime, RETURN_TIMES, saveReturnTime } from '@/lib/sell/returns'

export default function ReturnTime({
  client,
  placeId,
}: {
  client: SupabaseClient
  placeId: number
}) {
  const [minutes, setMinutes] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let here = true
    readReturnTime(client)
      .then((found) => here && setMinutes(found))
      .catch(() => here && setProblem('Could not load this. Check the internet.'))
    return () => {
      here = false
    }
  }, [client])

  async function pick(choice: number) {
    setBusy(true)
    const failed = await saveReturnTime(client, placeId, choice)
    setBusy(false)
    setProblem(failed)
    if (!failed) setMinutes(choice)
  }

  return (
    <div className={styles.card}>
      <div className={styles.sectionHead}>
        <i>
          <Icon name="refresh" size={20} />
        </i>
        <div>
          <b>Returns</b>
          <small>How long after a sale a medicine may come back</small>
        </div>
      </div>
      <div className={pickStyles.pickButtons} role="group" aria-label="How long">
        {RETURN_TIMES.map((one) => (
          <button
            key={one.minutes}
            type="button"
            className={pickStyles.chip}
            aria-pressed={one.minutes === minutes}
            disabled={busy || minutes === null}
            onClick={() => void pick(one.minutes)}
          >
            {one.words}
          </button>
        ))}
      </div>
      {problem ? (
        <p className={styles.error} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  )
}
