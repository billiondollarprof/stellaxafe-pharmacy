/*
 * app/sell/_parts/PayWindow.tsx: the total, how the customer paid, and Confirm.
 *
 * Why: request 374: cash, transfer or POS. The stock comes off by itself when
 * the sale is confirmed.
 *
 * For a returned medicine changed for another (request 390), it asks only for
 * the rest, or how the balance goes back, or nothing when they are equal.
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
  due,
  changing,
  sent,
  busy,
  problem,
  onConfirm,
  onClose,
}: {
  // What is left to pay. Below 0: what goes back to the customer.
  due: number
  // This sale is for a returned medicine.
  changing: boolean
  // It was sent this way and no answer came back.
  sent: PaidBy | null
  busy: boolean
  problem: string | null
  onConfirm: (paidBy: PaidBy) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState<PaidBy | null>(null)
  // Nothing to pay and nothing to give back: there is no way to choose.
  const even = changing && due === 0
  const paidBy = sent ?? (even ? 'cash' : picked)
  const back = due < 0
  const title = even ? 'Nothing to pay' : back ? 'Give the balance back' : 'How did they pay?'
  const ways = (Object.keys(PAID_WORDS) as PaidBy[]).filter((one) => !back || one !== 'pos')
  return (
    <FloatingWindow
      title={title}
      why={
        even
          ? 'What came back costs the same. Confirm, and the app puts the stock right.'
          : back
            ? 'The new one costs less. Choose how the rest goes back.'
            : changing
              ? 'This is the rest, after what came back. Confirm when the money is in.'
              : 'Confirm when the money is in. The app then takes it off the stock.'
      }
      onClose={() => (busy ? undefined : onClose())}
    >
      {even ? null : <p className={styles.big}>{naira(Math.abs(due))}</p>}
      {even ? null : (
        <div className={styles.ways} role="group" aria-label={title}>
          {ways.map((one) => (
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
      )}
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
