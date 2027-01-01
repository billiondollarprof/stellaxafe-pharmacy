/*
 * app/returns/page.tsx: Returns. The sales that can still come back, found by
 * the receipt number or the medicine, then the form for one of them.
 *
 * Why: request 390 (Anthony, 2026-12-31): a customer brings a medicine back
 * within 24 hours (or the place's own time), for the money or for another one.
 *
 * Never: list a sale this person may not take back. The database refuses it
 * too, every time.
 */
'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import ReturnForm from './_parts/ReturnForm'
import styles from './_parts/returns.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import Receipt from '@/components/receipt/Receipt'
import AppShell from '@/components/shell/AppShell'
import { rightsOf } from '@/lib/auth/rights'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { onChange } from '@/lib/live/changes'
import { hasWord } from '@/lib/medicines/medicines'
import { noteMove } from '@/lib/nav/back'
import { loadSales, saleNote, saleTitle, type Sale } from '@/lib/sell/history'
import { naira } from '@/lib/sell/prices'
import { whenWords, type ReceiptOf } from '@/lib/sell/receipt'
import {
  canStillReturn,
  loadReasons,
  mayReturn,
  readReturnTime,
  REASONS,
  timeWords,
} from '@/lib/sell/returns'
import { serverNow } from '@/lib/time/serverTime'

// A day's sales of a busy place, and the lines shown before typing.
const DAY = 500
const MOST = 40

const found = (sale: Sale, letters: string) =>
  !letters ||
  String(sale.number).startsWith(letters) ||
  sale.lines.some((line) => hasWord(line.medicine?.name ?? '', letters))

function Returns() {
  const auth = useAuth()
  useRightPage(auth.status, '/returns/')
  const { client, staff } = auth
  const router = useRouter()
  const asked = Number(useSearchParams().get('sale')) || null
  const [sales, setSales] = useState<Sale[] | null>(null)
  const [minutes, setMinutes] = useState<number | null>(null)
  const [reasons, setReasons] = useState(REASONS)
  const [failed, setFailed] = useState(false)
  const [typed, setTyped] = useState('')
  const [receipt, setReceipt] = useState<ReceiptOf | null>(null)

  // ===== 1. The sales still in time, again after each change =====
  const load = useCallback(async () => {
    if (!client) return
    try {
      const time = await readReturnTime(client)
      const since = new Date(serverNow().getTime() - time * 60_000)
      const [fresh, words] = await Promise.all([
        time ? loadSales(client, undefined, DAY, since) : [],
        loadReasons(client),
      ])
      setMinutes(time)
      setSales(fresh)
      setReasons(words)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [client])
  useEffect(() => {
    if (auth.status !== 'ready' || !client) return
    const timer = window.setTimeout(load, 0)
    const stop = onChange(client, 'records', () => void load())
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [auth.status, load, client])

  if (auth.status !== 'ready' || !client || !staff) return null
  const inCharge = rightsOf(staff).make_owner
  const mine = (sales ?? []).filter(
    (sale) => mayReturn(sale, staff.id, inCharge) && canStillReturn(sale, minutes ?? 0),
  )
  const open = mine.find((sale) => sale.id === asked)
  const letters = typed.trim().toLowerCase()
  const shown = mine.filter((sale) => found(sale, letters))
  const time = timeWords(minutes ?? 1440)

  // ===== 2. The page =====
  return (
    <AppShell>
      <div className={styles.page}>
        <h2>Returns</h2>
        {failed ? (
          <p className={styles.error}>
            The sales could not be read. A return needs the internet. Check it.
          </p>
        ) : null}
        {!sales && !failed ? <p className={styles.muted}>Loading…</p> : null}
        {minutes === 0 ? (
          <p className={styles.muted}>This pharmacy does not take returns.</p>
        ) : sales && asked && !open && !receipt ? (
          <p className={styles.muted}>
            This sale cannot be returned. Its {time} passed, or all of it came back.
          </p>
        ) : open ? (
          <ReturnForm
            key={open.id}
            client={client}
            staff={staff}
            sale={open}
            reasons={reasons}
            onDone={(done) => {
              setReceipt(done)
              setTyped('')
              router.replace('/returns/')
              void load()
            }}
          />
        ) : sales ? (
          <>
            <input
              className={styles.find}
              type="search"
              aria-label="Find the sale"
              placeholder="Receipt number, or the medicine"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
            <p className={styles.muted}>
              {inCharge ? 'Sales' : 'Your sales'} from the last {time.replace(/^1 /, '')}.
            </p>
            <div className={styles.list}>
              {shown.slice(0, MOST).map((sale) => (
                <button
                  key={sale.id}
                  type="button"
                  className={styles.sale}
                  onClick={() => {
                    noteMove()
                    router.push(`/returns/?sale=${sale.id}`)
                    window.scrollTo({ top: 0 })
                  }}
                >
                  <span className={styles.name}>
                    <b>{saleTitle(sale)}</b>
                    <small>{saleNote(sale, whenWords(sale.created_at), inCharge)}</small>
                  </span>
                  <b>{naira(sale.total)}</b>
                </button>
              ))}
              {shown.length > MOST ? (
                <p className={styles.muted}>
                  {shown.length - MOST} more. Type the receipt number to find one.
                </p>
              ) : null}
              {shown.length === 0 ? (
                <p className={styles.muted}>
                  {letters
                    ? inCharge
                      ? `Not here. It may be older than ${time}.`
                      : `Not here. It may be older than ${time}, or somebody else sold it.`
                    : 'No sales that can be returned.'}
                </p>
              ) : null}
            </div>
          </>
        ) : null}
        {receipt ? (
          <FloatingWindow title="Returned" onClose={() => setReceipt(null)}>
            <Receipt receipt={receipt} />
            <div className={windowStyles.buttons}>
              <button
                type="button"
                className={`${windowStyles.button} ${windowStyles.primary}`}
                onClick={() => setReceipt(null)}
              >
                Done
              </button>
            </div>
          </FloatingWindow>
        ) : null}
      </div>
    </AppShell>
  )
}

// The address decides which sale is open, so the page waits for it.
export default function ReturnsPage() {
  return (
    <Suspense>
      <Returns />
    </Suspense>
  )
}
