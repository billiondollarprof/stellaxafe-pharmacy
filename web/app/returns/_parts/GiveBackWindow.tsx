/*
 * app/returns/_parts/GiveBackWindow.tsx: the money to hand back, cash or
 * transfer, and Confirm.
 *
 * Why: request 390, and every "are you sure?" is a floating window.
 *
 * Never: change the way it goes back after it was sent and got no answer.
 */
'use client'

import { useState } from 'react'
import styles from './returns.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { naira } from '@/lib/sell/prices'
import type { GivenBy } from '@/lib/sell/returns'
import { PAID_WORDS } from '@/lib/sell/sell'

export default function GiveBackWindow({
  total,
  sent,
  busy,
  problem,
  onConfirm,
  onClose,
}: {
  total: number
  // It was sent this way and no answer came back.
  sent: GivenBy | null
  busy: boolean
  problem: string | null
  onConfirm: (givenBy: GivenBy) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState<GivenBy | null>(null)
  const givenBy = sent ?? picked
  return (
    <FloatingWindow
      title="Give the money back?"
      why="Choose how it goes back. The return is then written beside the sale."
      onClose={() => (busy ? undefined : onClose())}
    >
      <p className={styles.big}>{naira(total)}</p>
      <div className={styles.two} role="group" aria-label="How does it go back?">
        {(['cash', 'transfer'] as GivenBy[]).map((one) => (
          <button
            key={one}
            type="button"
            className={styles.way}
            aria-pressed={givenBy === one}
            disabled={busy || (sent !== null && sent !== one)}
            onClick={() => setPicked(one)}
          >
            {PAID_WORDS[one]}
          </button>
        ))}
      </div>
      {problem ? <p className={windowStyles.problem}>{problem}</p> : null}
      <div className={windowStyles.buttons}>
        <button type="button" className={windowStyles.button} disabled={busy} onClick={onClose}>
          Go back
        </button>
        <button
          type="button"
          className={`${windowStyles.button} ${windowStyles.primary}`}
          disabled={busy || !givenBy}
          onClick={() => givenBy && onConfirm(givenBy)}
        >
          {busy ? 'Saving…' : sent ? 'Try again' : 'Confirm'}
        </button>
      </div>
    </FloatingWindow>
  )
}
