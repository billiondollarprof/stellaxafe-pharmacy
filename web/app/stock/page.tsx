/*
 * app/stock/page.tsx: Stock. What is in the store now, each with its expiry
 * dates, and what is close to expiry.
 *
 * Why: Anthony, 2026-12-29 (request 374): "the moment they finish the last
 * one, it's no longer in the list of what is in the store... when the
 * medicine is about expiring, the system usually alerts that the expiry date
 * is close." The nearest date is first, because it is offered first.
 *
 * Never: show a medicine with none left. It is still found in Stock in.
 */
'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import AlertDays from './_parts/AlertDays'
import ShortList from './_parts/ShortList'
import TakeOff from './_parts/TakeOff'
import styles from './_parts/stock.module.css'
import AppShell from '@/components/shell/AppShell'
import FindBar from '@/components/find/FindBar'
import Icon from '@/components/shell/Icon'
import { noteMove } from '@/lib/nav/back'
import { useRightPage } from '@/lib/auth/routes'
import { rightsOf } from '@/lib/auth/rights'
import { useAuth } from '@/lib/auth/session'
import { onChange } from '@/lib/live/changes'
import { findByBarcode } from '@/lib/medicines/medicines'
import {
  countWords,
  daysLeft,
  expiryState,
  expiryWords,
  loadStock,
  readAlertDays,
  USUAL_ALERT,
  type InStore,
  type StockMedicine,
} from '@/lib/stock/stock'

function Stock() {
  const auth = useAuth()
  useRightPage(auth.status, '/stock/')
  const { client, staff } = auth
  const router = useRouter()
  // The tab is kept in the address, so a refresh and Home's alert open it.
  const closeTab = useSearchParams().get('tab') === 'expiry'

  const [store, setStore] = useState<InStore[] | null>(null)
  const [alertDays, setAlertDays] = useState(USUAL_ALERT)
  const [failed, setFailed] = useState(false)
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  // The one whose expired stock is being taken off.
  const [takingOff, setTakingOff] = useState<InStore | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // ===== 1. Load it, and again after each change =====
  const load = useCallback(async () => {
    if (!client) return
    try {
      const [fresh, days] = await Promise.all([loadStock(client), readAlertDays(client)])
      setStore(fresh)
      setAlertDays(days)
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

  // ===== 2. What is close to its date, or past it, nearest first =====
  const close = useMemo(
    () =>
      (store ?? [])
        .filter((one) => expiryState(one.batches[0].expires_on, alertDays))
        .sort((a, b) =>
          (a.batches[0].expires_on ?? '').localeCompare(b.batches[0].expires_on ?? ''),
        ),
    [store, alertDays],
  )
  const medicines = useMemo(() => (store ?? []).map((one) => one.medicine), [store])
  const letters = typed.trim().toLowerCase()
  const shown = (closeTab ? close : (store ?? [])).filter((one) =>
    one.medicine.name
      .toLowerCase()
      .split(/[\s-]+/)
      .some((word, index) =>
        index === 0
          ? one.medicine.name.toLowerCase().startsWith(letters)
          : word.startsWith(letters),
      ),
  )

  if (auth.status !== 'ready' || !client || !staff) return null
  const mayChange = rightsOf(staff).restock

  // Scanned or spoken (request 305): that one, opened, with its dates.
  function show(medicine: StockMedicine | null) {
    setMessage(medicine ? null : 'Nothing in the store has that barcode.')
    if (!medicine) return
    if (closeTab) router.replace('/stock/')
    setTyped(medicine.name)
    setOpen(medicine.id)
  }

  // "Expired", or "42 days left".
  function dateTag(date: string | null) {
    const state = expiryState(date, alertDays)
    if (!state || !date) return null
    const left = daysLeft(date)
    return (
      <span className={`${styles.tag} ${state === 'expired' ? styles.tagRed : styles.tagAmber}`}>
        {state === 'expired'
          ? 'Expired'
          : left === 0
            ? 'Last day today'
            : `${left} ${left === 1 ? 'day' : 'days'} left`}
      </span>
    )
  }

  // ===== 3. The page =====
  return (
    <AppShell>
      <div className={styles.page}>
        <div className={styles.top}>
          <h2>Stock</h2>
          {mayChange ? (
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              onClick={() => router.push('/stock/in/')}
            >
              Receive stock
            </button>
          ) : null}
        </div>

        {message ? (
          <p className={styles.good} role="status">
            {message}
          </p>
        ) : null}

        {/* More sold with no internet than there was (request 389). */}
        {mayChange ? <ShortList client={client} /> : null}

        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={!closeTab}
            onClick={() => router.replace('/stock/')}
          >
            In the store ({store?.length ?? '·'})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={closeTab}
            onClick={() => router.replace('/stock/?tab=expiry')}
          >
            Close to expiry ({store ? close.length : '·'})
          </button>
        </div>

        {closeTab && staff.can_admin ? (
          <AlertDays
            client={client}
            placeId={staff.place_id}
            days={alertDays}
            onSaved={setAlertDays}
          />
        ) : null}

        <FindBar
          label="Find in the store"
          placeholder="Find in the store: type the first letters"
          typed={typed}
          onType={setTyped}
          lines={medicines}
          onSaid={(medicine) => show(medicine)}
          onCode={(code) => show(findByBarcode(medicines, code))}
        />

        {failed ? (
          <p className={styles.error}>The store could not be read. Check the internet.</p>
        ) : null}
        {!store && !failed ? <p className={styles.muted}>Loading…</p> : null}
        {store && shown.length === 0 ? (
          <p className={styles.muted}>
            {letters
              ? 'None in the store.'
              : closeTab
                ? `Nothing expires in the next ${alertDays} days.`
                : 'Nothing in the store yet. Receive stock puts the first one here.'}
          </p>
        ) : null}

        <div className={styles.list}>
          {shown.map((one) => {
            const isOpen = open === one.medicine.id
            return (
              <div key={one.medicine.id} className={styles.group}>
                <button
                  type="button"
                  className={styles.groupHead}
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : one.medicine.id)}
                >
                  <span className={styles.name}>
                    <b>
                      {one.medicine.name} {one.medicine.strength}
                    </b>
                    <small>
                      {countWords(one.total, one.medicine)} ·{' '}
                      {expiryWords(one.batches[0].expires_on)}
                    </small>
                    {one.medicine.prescription_only ? (
                      <small className={styles.prescription}>Prescription only</small>
                    ) : null}
                  </span>
                  {dateTag(one.batches[0].expires_on)}
                  <span className={styles.arrow}>
                    <Icon name="chevron" size={18} />
                  </span>
                </button>
                {isOpen ? (
                  <ul className={styles.dates}>
                    {one.batches.map((batch) => (
                      <li key={batch.expires_on ?? 'none'}>
                        <span>
                          {expiryWords(batch.expires_on)} {dateTag(batch.expires_on)}
                        </span>
                        <span>{countWords(batch.remaining, one.medicine)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {isOpen && mayChange ? (
                  <div className={`${styles.buttons} ${styles.under}`}>
                    {one.batches.some((batch) => expiryState(batch.expires_on, 0) === 'expired') ? (
                      <button
                        type="button"
                        className={`${styles.button} ${styles.red}`}
                        onClick={() => {
                          setMessage(null)
                          setTakingOff(one)
                        }}
                      >
                        Take expired off
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => {
                        noteMove()
                        router.push(`/stock/count/?medicine=${one.medicine.id}`)
                      }}
                    >
                      Count or correct
                    </button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
        {takingOff ? (
          <TakeOff
            client={client}
            one={takingOff}
            onClose={() => setTakingOff(null)}
            onDone={(words) => {
              setTakingOff(null)
              setMessage(words)
              void load()
            }}
          />
        ) : null}
      </div>
    </AppShell>
  )
}

// The address is read in the browser, so the page waits for it.
export default function StockPage() {
  return (
    <Suspense fallback={null}>
      <Stock />
    </Suspense>
  )
}
