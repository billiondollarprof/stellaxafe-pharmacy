/*
 * app/returns/_parts/ReturnForm.tsx: one sale, what comes back from it, and the
 * money or another medicine for the customer.
 *
 * Why: request 390 (Anthony, 2026-12-31). "Change for another" opens Sell with
 * this money already counted; nothing is saved until the new sale is confirmed.
 *
 * Never: change what was sent when no answer came back. It may be saved.
 */
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import GiveBackWindow from './GiveBackWindow'
import ReturnLine from './ReturnLine'
import styles from './returns.module.css'
import type { StaffMember } from '@/lib/auth/session'
import { rightsOf } from '@/lib/auth/rights'
import { noteMove } from '@/lib/nav/back'
import { noInternet } from '@/lib/offline/within'
import { lineName, type Sale } from '@/lib/sell/history'
import { addUp, naira, times } from '@/lib/sell/prices'
import { soldWords, whenWords, type ReceiptOf } from '@/lib/sell/receipt'
import {
  freshChoice,
  leftOf,
  moneyBack,
  NO_INTERNET,
  saveReturn,
  weigh,
  type Choice,
  type GivenBy,
  type Returning,
} from '@/lib/sell/returns'
import { useBasket } from '@/lib/sell/useBasket'
import { serverNow } from '@/lib/time/serverTime'

export default function ReturnForm({
  client,
  staff,
  sale,
  reasons,
  onDone,
}: {
  client: SupabaseClient
  staff: StaffMember
  sale: Sale
  reasons: string[]
  onDone: (receipt: ReceiptOf) => void
}) {
  const router = useRouter()
  const { basket, keep } = useBasket(staff.id)
  // One medicine in the sale: that is the one. It is ticked already.
  const [choices, setChoices] = useState<Record<number, Choice>>(() => {
    const open = sale.lines.filter((line) => leftOf(sale, line) > 0)
    return open.length === 1 ? { [open[0].id]: freshChoice() } : {}
  })
  const [returnKey, setReturnKey] = useState(() => crypto.randomUUID())
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [sent, setSent] = useState<{ items: Returning[]; givenBy: GivenBy } | null>(null)

  // ===== 1. What comes back, and what it comes to =====
  const picked = sale.lines.filter((line) => choices[line.id])
  const weighed = picked.map((line) => weigh(sale, line, choices[line.id]).item)
  const items = weighed.filter((one) => one !== null)
  const whole = items.length > 0 && items.length === weighed.length
  const total = moneyBack(sale, sent?.items ?? items)

  // ===== 2. The money back =====
  async function giveBack(givenBy: GivenBy) {
    if (!sent && noInternet()) {
      setProblem(NO_INTERNET)
      return
    }
    const now = sent ?? { items, givenBy }
    setBusy(true)
    setProblem(null)
    const answer = await saveReturn(
      client,
      { returnKey, saleId: sale.id, items: now.items },
      now.givenBy,
    )
    setBusy(false)
    if ('problem' in answer) {
      setSent(answer.sure ? null : now)
      // Refused: the next try is a new one.
      if (answer.sure) setReturnKey(crypto.randomUUID())
      setProblem(answer.problem)
      return
    }
    onDone({
      place: staff.place?.name ?? 'Pharmacy',
      number: answer.number,
      name: `Return ${answer.number}, for receipt ${sale.number}`,
      when: serverNow().toISOString(),
      seller: staff.full_name,
      paidBy: now.givenBy,
      total: answer.total,
      foot: `Given back, ${now.givenBy} · Taken by ${staff.full_name}`,
      lines: now.items.map((item) => {
        const line = sale.lines.find((one) => one.id === item.line_id)!
        return {
          key: line.id,
          name: lineName(line),
          what: `${soldWords(
            { way: line.sold_as, count: item.count, price: line.price },
            line.medicine ?? { unit: 'piece' },
          )} · ${item.reason}`,
          amount: times(line.price, item.count),
        }
      }),
    })
  }

  // ===== 3. Another medicine for it =====
  function changeForAnother() {
    if (basket.sent || basket.lines.length > 0) {
      setProblem('Sell has a sale that is not finished. Finish it first, or take it out.')
      return
    }
    keep({
      ...basket,
      change: { returnKey, saleId: sale.id, receipt: sale.number, items, total: addUp([total]) },
    })
    noteMove()
    router.push('/sell/')
  }

  // ===== 4. The form =====
  return (
    <div className={styles.form}>
      <p className={styles.muted}>
        Receipt {sale.number} · {whenWords(sale.created_at)} · {sale.seller?.full_name ?? 'Staff'}
      </p>
      {sent ? (
        <p className={styles.error}>This return is not finished. It is never saved twice.</p>
      ) : (
        <>
          <p className={styles.label}>Tick what comes back</p>
          {sale.lines.map((line) => (
            <ReturnLine
              key={line.id}
              sale={sale}
              line={line}
              reasons={reasons}
              choice={choices[line.id]}
              onChange={(choice) => {
                setProblem(null)
                setChoices((now) => {
                  const next = { ...now }
                  if (choice) next[line.id] = choice
                  else delete next[line.id]
                  return next
                })
              }}
            />
          ))}
        </>
      )}
      {whole || sent ? (
        <p className={styles.total}>
          <span>Money back</span>
          <span>{naira(total)}</span>
        </p>
      ) : picked.length > 0 ? (
        <p className={styles.muted}>
          {picked.some((line) => choices[line.id].reason.trim().length < 2)
            ? 'Say why it comes back.'
            : 'Check how many, and the expiry date that is on it.'}
        </p>
      ) : null}
      {problem && !asking ? <p className={styles.error}>{problem}</p> : null}
      <div className={styles.buttons}>
        {rightsOf(staff).sell && !sent ? (
          <button
            type="button"
            className={styles.button}
            disabled={!whole}
            onClick={changeForAnother}
          >
            Change for another
          </button>
        ) : null}
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          disabled={!whole && !sent}
          onClick={() => {
            setProblem(null)
            setAsking(true)
          }}
        >
          {sent ? 'Finish this return' : 'Give the money back'}
        </button>
      </div>
      {asking ? (
        <GiveBackWindow
          total={total}
          sent={busy ? null : (sent?.givenBy ?? null)}
          busy={busy}
          problem={problem}
          onConfirm={(givenBy) => void giveBack(givenBy)}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </div>
  )
}
