/*
 * components/receipt/Receipt.tsx: the receipt of one sale, to print or send.
 *
 * Why: request 374: "receipt to print or send". The same receipt after a sale
 * and from the history.
 *
 * How it prints: a copy is put beside the app on the page, and only that copy
 * goes on paper, on an 80 mm roll or a normal sheet.
 *
 * Never: put a customer's name or number on it, or send it by itself. The
 * person picks who gets it, in the phone's own share list.
 */
'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './receipt.module.css'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { naira } from '@/lib/sell/prices'
import {
  receiptFoot,
  receiptName,
  receiptText,
  whenWords,
  type ReceiptOf,
} from '@/lib/sell/receipt'

// ===== 1. The paper =====
function Paper({ receipt }: { receipt: ReceiptOf }) {
  return (
    <div className={styles.paper}>
      <b className={styles.place}>{receipt.place}</b>
      <span>
        {receiptName(receipt)} · {whenWords(receipt.when)}
      </span>
      <ul>
        {receipt.lines.map((line) => (
          <li key={line.key}>
            <span>
              {line.name}
              <small>{line.what}</small>
            </span>
            <span>{naira(line.amount)}</span>
          </li>
        ))}
      </ul>
      <p className={styles.total}>
        <span>Total</span>
        <span>{naira(receipt.total)}</span>
      </p>
      {receipt.after?.map((one) => (
        <p key={one.words} className={styles.after}>
          <span>{one.words}</span>
          <span>{naira(one.amount)}</span>
        </p>
      ))}
      <span>{receiptFoot(receipt)}</span>
    </div>
  )
}

// ===== 2. On the screen, with Print and Send =====
export default function Receipt({ receipt }: { receipt: ReceiptOf }) {
  const [said, setSaid] = useState<string | null>(null)

  async function send() {
    const text = receiptText(receipt)
    try {
      if (navigator.share) {
        await navigator.share({ text })
        return
      }
      await navigator.clipboard.writeText(text)
      setSaid('Copied. Paste it in a message.')
    } catch (error) {
      // Closing the share list is not a problem.
      if ((error as Error).name !== 'AbortError') setSaid('It could not be sent. Print it instead.')
    }
  }

  return (
    <>
      <div className={styles.shown}>
        <Paper receipt={receipt} />
      </div>
      {createPortal(
        <div className={styles.print} aria-hidden="true">
          <Paper receipt={receipt} />
        </div>,
        document.body,
      )}
      {said ? (
        <p className={styles.said} role="status">
          {said}
        </p>
      ) : null}
      <div className={windowStyles.buttons}>
        <button type="button" className={windowStyles.button} onClick={() => window.print()}>
          Print
        </button>
        <button type="button" className={windowStyles.button} onClick={() => void send()}>
          Send
        </button>
      </div>
    </>
  )
}
