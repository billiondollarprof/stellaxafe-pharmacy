/*
 * app/sell/_parts/PayWindow.tsx: the total, how the customer paid, and Confirm.
 *
 * Why: request 374: cash, transfer or POS. The stock comes off by itself when
 * the sale is confirmed.
 *
 * Never: change the way to pay after the sale was sent and got no answer.
 */
'use client'

import { useState } from 'react'
import styles from './sell.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { naira } from '@/lib/sell/prices'
import { PAID_WORDS, type PaidBy } from '@/lib/sell/sell'

export default function PayWindow({
  total,
  sent,
  busy,
  problem,
  onConfirm,
  onClose,
}: {
  total: number
  // It was sent this way and no answer came back.
  sent: PaidBy | null
  busy: boolean
  problem: string | null
  onConfirm: (paidBy: PaidBy) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState<PaidBy | null>(null)
  const paidBy = sent ?? picked
  return (
    <FloatingWindow
      title="How did they pay?"
      why="Confirm when the money is in. The app then takes it off the stock."
      onClose={() => (busy ? undefined : onClose())}
    >
      <p className={styles.big}>{naira(total)}</p>
      <div className={styles.ways} role="group" aria-label="How did they pay?">
        {(Object.keys(PAID_WORDS) as PaidBy[]).map((one) => (
          <button
            key={one}
            type="button"
            className={styles.way}
            aria-pressed={paidBy === one}
            disabled={busy || (sent !== null && sent !== one)}
            onClick={() => setPicked(one)}
          >
            <b>{PAID_WORDS[one]}</b>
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
          disabled={busy || !paidBy}
          onClick={() => paidBy && onConfirm(paidBy)}
        >
          {busy ? 'Saving…' : sent ? 'Try again' : 'Confirm'}
        </button>
      </div>
    </FloatingWindow>
  )
}
