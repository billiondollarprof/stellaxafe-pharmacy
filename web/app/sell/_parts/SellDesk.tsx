/*
 * app/sell/_parts/SellDesk.tsx: finding what the customer wants, the sale so
 * far, the money, and the receipt.
 *
 * Why: requests 374 and 384. Only what is in the store is listed, because only
 * that can be sold. The medicine picked is in the address (?medicine=2), so
 * Back goes to the list, one step (request 380).
 *
 * With no internet the sale is kept on this device and sent later (request 389,
 * lib/sell/finish.ts).
 *
 * A returned medicine changed for another comes here with its money counted
 * (request 390). That one needs the internet.
 *
 * Never: take anything off the stock here. The database does, when it has the
 * sale.
 */
'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import PayWindow from './PayWindow'
import SaleCard from './SaleCard'
import styles from './sell.module.css'
import SellForm from './SellForm'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import FindBar from '@/components/find/FindBar'
import Receipt from '@/components/receipt/Receipt'
import Icon from '@/components/shell/Icon'
import type { StaffMember } from '@/lib/auth/session'
import { rightsOf } from '@/lib/auth/rights'
import { findByBarcode, hasWord } from '@/lib/medicines/medicines'
import { noteMove } from '@/lib/nav/back'
import { noInternet } from '@/lib/offline/within'
import { useShowBeside } from '@/lib/screen/beside'
import { useShowOnScreen } from '@/lib/screen/till'
import { changeLines } from '@/lib/sell/history'
import { addUp, priceWords } from '@/lib/sell/prices'
import { soldWords, whenWords, type ReceiptOf } from '@/lib/sell/receipt'
import { finishChange, NO_INTERNET } from '@/lib/sell/returns'
import { leftAfter, priceLine, toSend, totalOf, type Line, type PaidBy } from '@/lib/sell/sell'
import { finishSale } from '@/lib/sell/finish'
import { useBasket } from '@/lib/sell/useBasket'
import { serverNow } from '@/lib/time/serverTime'
import { countWords, type StockMedicine } from '@/lib/stock/stock'
import { useKeptStore } from '@/lib/stock/useKeptStore'

// More lines than this and a person types a letter instead.
const MOST = 40

export default function SellDesk({
  client,
  staff,
}: {
  client: SupabaseClient
  staff: StaffMember
}) {
  const router = useRouter()
  const asked = Number(useSearchParams().get('medicine')) || null
  const { store, failed, oldFrom, load } = useKeptStore(client, staff.id)
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const { basket, keep, clear } = useBasket(staff.id)
  const [paying, setPaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<ReceiptOf | null>(null)
  const pickedHere = useRef(false)

  // ===== 1. What is in the store: the kept list at once, then the fresh one =====
  const medicines = useMemo(() => (store ?? []).map((one) => one.medicine), [store])
  const letters = typed.trim().toLowerCase()
  const found = (store ?? []).filter(
    ({ medicine }) =>
      !letters ||
      hasWord(medicine.name, letters) ||
      medicine.name.toLowerCase().startsWith(letters) ||
      hasWord(medicine.ingredient ?? '', letters),
  )
  const open = store?.find((one) => one.medicine.id === asked)
  const priced = basket.lines.map((line) => priceLine(line, store ?? []))
  const good = priced.filter((one) => one !== null)

  // The sale as people read it: for the receipt, and for the customer's screen.
  const readable = good.map(({ line, one, price, amount }) => ({
    key: line.key,
    name: `${one.medicine.name} ${one.medicine.strength ?? ''}`.trim(),
    what: soldWords({ way: line.way, count: line.count, price }, one.medicine),
    amount,
  }))
  // The customer sees the same sale, "Paid" after it, then the welcome.
  const waiting = basket.sent?.receipt
  const selling = waiting ?? { lines: readable, total: totalOf(good) }
  const change = basket.change ?? null
  // What is still to pay. Below 0: what goes back to the customer.
  const due = addUp([selling.total, -(change?.total ?? 0)])
  const showing = receipt
    ? {
        state: 'paid' as const,
        lines: [],
        // Changed for another: only what was paid on top of it.
        total: Math.max(0, addUp([receipt.total, receipt.after?.[0]?.amount ?? 0])),
      }
    : store === null
      ? undefined
      : selling.lines.length
        ? {
            state: 'selling' as const,
            lines: change
              ? [
                  ...selling.lines,
                  { key: -1, name: 'Returned medicine', what: '', amount: -change.total },
                ]
              : selling.lines,
            total: due,
          }
        : null
  // The second screen of this computer, then a separate tablet if there is one.
  useShowBeside(staff.place?.name ?? 'Pharmacy', showing)
  useShowOnScreen(client, staff.place_id, showing)

  // ===== 2. Picking one, and adding it =====
  function pick(medicine: StockMedicine) {
    setMessage(null)
    noteMove()
    pickedHere.current = true
    router.push(`/sell/?medicine=${medicine.id}`)
    window.scrollTo({ top: 0 })
  }
  function add(line: Omit<Line, 'key'>) {
    const key = Math.max(0, ...basket.lines.map((one) => one.key)) + 1
    keep({ ...basket, lines: [...basket.lines, { ...line, key }] })
    setTyped('')
    if (pickedHere.current) router.back()
    else router.replace('/sell/')
    pickedHere.current = false
    window.scrollTo({ top: 0 })
  }

  // ===== 3. Taking the money =====
  async function confirm(paidBy: PaidBy) {
    if (change && !basket.sent && noInternet()) {
      setProblem(NO_INTERNET)
      return
    }
    setBusy(true)
    setProblem(null)
    const givenBy = due < 0 && paidBy !== 'pos' ? paidBy : null
    const sent = basket.sent ?? {
      paidBy,
      givenBy,
      lines: toSend(good),
      receipt: {
        place: staff.place?.name ?? 'Pharmacy',
        when: serverNow().toISOString(),
        seller: staff.full_name,
        paidBy,
        total: totalOf(good),
        lines: readable,
        ...(change
          ? {
              after: changeLines(totalOf(good), change.total, paidBy, givenBy),
              foot: `Sold by ${staff.full_name}`,
            }
          : {}),
      },
    }
    // Kept before it goes, so a refresh half way still knows it was sent.
    keep({ ...basket, sent })
    // A change is never kept to send later: it needs its answer (request 390).
    const answer = change
      ? await finishChange(client, change, basket.saleKey, sent)
      : await finishSale(client, staff.id, basket.saleKey, sent)
    setBusy(false)
    if ('problem' in answer) {
      if (answer.sure) keep({ ...basket, sent: null })
      setProblem(answer.problem)
      void load()
      return
    }
    setReceipt({ ...sent.receipt, number: answer.number })
    setPaying(false)
    clear()
    void load()
  }

  // ===== 4. The screen =====
  if (store === null)
    return failed ? (
      <p className={styles.error}>The store could not be read. Check the internet.</p>
    ) : (
      <p className={styles.muted}>Loading…</p>
    )
  if (asked && open && !basket.sent)
    return (
      <SellForm
        key={open.medicine.id}
        medicine={open.medicine}
        batches={leftAfter(open.batches, basket.lines, open.medicine.id)}
        pricer={rightsOf(staff).restock}
        onAdd={add}
      />
    )
  return (
    <>
      {oldFrom ? (
        <p className={styles.muted} role="status">
          No internet. You can still sell. This list is from {whenWords(oldFrom)}.
        </p>
      ) : null}
      {message ? (
        <p className={styles.muted} role="status">
          {message}
        </p>
      ) : null}
      <div className={styles.desk}>
        <div className={styles.find}>
          <FindBar
            label="Find what the customer wants"
            placeholder="Find it: type the first letters"
            typed={typed}
            onType={setTyped}
            lines={medicines}
            onSaid={pick}
            onCode={(code) => {
              const known = findByBarcode(medicines, code)
              if (known) pick(known)
              else setMessage('Nothing in the store has that barcode.')
            }}
          />
        </div>
        <SaleCard
          lines={basket.lines}
          priced={priced}
          sent={basket.sent?.receipt ?? null}
          change={change}
          due={due}
          onDropChange={() => keep({ ...basket, change: null })}
          onRemove={(key) =>
            keep({ ...basket, lines: basket.lines.filter((line) => line.key !== key) })
          }
          onPay={() => {
            setProblem(null)
            setPaying(true)
          }}
        />
        <div className={styles.list}>
          {found.slice(0, MOST).map((one) => (
            <button
              key={one.medicine.id}
              type="button"
              className={styles.pickLine}
              disabled={basket.sent !== null}
              onClick={() => pick(one.medicine)}
            >
              <span className={styles.name}>
                <b>
                  {one.medicine.name} {one.medicine.strength}
                </b>
                <small>{countWords(one.total, one.medicine)} left</small>
                {priceWords(one.medicine) ? (
                  <small>{priceWords(one.medicine)}</small>
                ) : (
                  <small className={styles.amber}>No price yet</small>
                )}
              </span>
              <span className={styles.arrow}>
                <Icon name="chevron" size={18} />
              </span>
            </button>
          ))}
          {found.length > MOST ? (
            <p className={styles.muted}>
              {(found.length - MOST).toLocaleString('en-GB')} more. Type the first letters to find
              one.
            </p>
          ) : null}
          {found.length === 0 ? (
            <p className={styles.muted}>
              {letters ? 'None in the store.' : 'Nothing in the store yet. Receive stock first.'}
            </p>
          ) : null}
        </div>
      </div>
      {paying ? (
        <PayWindow
          due={due}
          changing={change !== null}
          sent={busy ? null : (basket.sent?.paidBy ?? null)}
          busy={busy}
          problem={problem}
          onConfirm={(paidBy) => void confirm(paidBy)}
          onClose={() => setPaying(false)}
        />
      ) : null}
      {receipt ? (
        <FloatingWindow
          title="Sold"
          why={
            receipt.number === null
              ? 'No internet. The sale is safe on this device and sends by itself. The receipt number comes then.'
              : undefined
          }
          onClose={() => setReceipt(null)}
        >
          <Receipt receipt={receipt} />
          <div className={windowStyles.buttons}>
            <button
              type="button"
              className={`${windowStyles.button} ${windowStyles.primary}`}
              onClick={() => setReceipt(null)}
            >
              Next customer
            </button>
          </div>
        </FloatingWindow>
      ) : null}
    </>
  )
}
