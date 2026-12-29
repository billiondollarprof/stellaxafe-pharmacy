/*
 * app/stock/in/_parts/StockInForm.tsx: Receive stock, what is left of this medicine, the
 * expiry dates and numbers that came in, and the check before Confirm.
 *
 * Why: Anthony, 2026-12-29 (request 374): "the system can be showing the
 * number that was left before... if they have multiple different expiry
 * dates... you have to enter those expiry dates separately, and the system
 * will have to show it... They just confirm and the system just takes it in."
 *
 * A size nobody has entered (how many in a pack or a carton) is asked once and
 * remembered after the stock is in (request 380).
 *
 * A pack usually shows a month and a year, which means the end of that month.
 * The day is there for a pack that shows one, so nothing is kept past its day.
 *
 * Never: save without the window that shows everything entered.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import ExpiryEntry, { countOf, dateOf, emptyEntry, type Entry } from './ExpiryEntry'
import type { Picked } from './FindMedicine'
import styles from '../../_parts/stock.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { addFromBigList } from '@/lib/medicines/big-list'
import { unitWord } from '@/lib/medicines/medicines'
import {
  cartonHolds,
  missingSizes,
  rememberSizes,
  sizesOf,
  type Sizes,
  type Way,
} from '@/lib/stock/count-in'
import {
  countWords,
  daysLeft,
  expiryWords,
  joinBatches,
  loadStock,
  stockIn,
  type InStore,
} from '@/lib/stock/stock'

export default function StockInForm({
  client,
  medicine,
  onSaved,
}: {
  client: SupabaseClient
  medicine: Picked
  onSaved: (words: string) => void
}) {
  // undefined: still being read. null: it could not be read.
  const [before, setBefore] = useState<InStore | null | undefined>(undefined)
  const [entries, setEntries] = useState<Entry[]>([emptyEntry(1, medicine)])
  // What is known about its card, pack and carton, and over it what is entered
  // here. The list can come back fresher while this is open, so it is not copied.
  const [entered, setEntered] = useState<Partial<Sizes>>({})
  const sizes: Sizes = { ...sizesOf(medicine), ...entered }
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const title = `${medicine.name} ${medicine.strength ?? ''}`.trim()

  // ===== 1. What was left before =====
  useEffect(() => {
    let current = true
    async function read() {
      const nothing: InStore = { medicine, total: 0, batches: [] }
      try {
        // Something only on the big list was never in this store.
        const [found] = medicine.fromBigList ? [] : await loadStock(client, medicine.id)
        if (current) setBefore(found ?? nothing)
      } catch {
        if (current) setBefore(null)
      }
    }
    void read()
    return () => {
      current = false
    }
  }, [client, medicine])

  // ===== 2. What is coming in =====
  const whole = entries.every((one) => dateOf(one) !== undefined && countOf(one, sizes) > 0)
  const expired = entries.some((one) => {
    const date = dateOf(one)
    return Boolean(date) && daysLeft(date!) < 0
  })
  const coming = whole
    ? joinBatches(
        entries.map((one) => ({ expires_on: dateOf(one) ?? null, remaining: countOf(one, sizes) })),
      )
    : []
  const total = coming.reduce((sum, one) => sum + one.remaining, 0)
  const after = joinBatches([...(before?.batches ?? []), ...coming])

  // Each missing size is asked in the first entry that needs it, once.
  function asksIn(index: number): Exclude<Way, 'unit'>[] {
    const before = entries.slice(0, index).flatMap((one) => missingSizes(one.way, medicine))
    return missingSizes(entries[index].way, medicine).filter((size) => !before.includes(size))
  }
  // A carton is answered in packs when it holds packs, and kept in the
  // smallest unit. A new pack size changes the carton with it.
  function setSize(which: Exclude<Way, 'unit'>, size: number | null) {
    const holdsPacks = cartonHolds(medicine) === 'pack'
    if (which === 'carton')
      setEntered({
        ...entered,
        carton: (size && size * (holdsPacks ? (sizes.pack ?? 0) : 1)) || null,
      })
    else if (which === 'pack' && !medicine.per_carton && holdsPacks)
      setEntered({ ...entered, pack: size, carton: null })
    else setEntered({ ...entered, [which]: size })
  }

  // ===== 3. Confirm =====
  async function confirm() {
    setBusy(true)
    setProblem(null)
    let id = medicine.id
    if (medicine.fromBigList) {
      const added = await addFromBigList(client, medicine.id)
      if ('problem' in added) {
        setBusy(false)
        setProblem(added.problem)
        return
      }
      id = added.id
    }
    const failed = await stockIn(
      client,
      id,
      coming.map((one) => ({ expires_on: one.expires_on, count: one.remaining })),
    )
    // Only the sizes these entries asked for.
    const asked = new Set(entries.flatMap((one) => missingSizes(one.way, medicine)))
    if (!failed && asked.size > 0)
      await rememberSizes(
        client,
        id,
        Object.fromEntries([...asked].map((which) => [which, sizes[which]])),
      )
    setBusy(false)
    if (failed) setProblem(failed)
    else onSaved(`${title}: ${countWords(total, medicine)} added to the store.`)
  }

  // ===== 4. The screen =====
  return (
    <div className={styles.stockIn}>
      <div className={styles.card}>
        <h3>{title}</h3>
        {medicine.prescription_only ? (
          <small className={styles.prescription}>Prescription only</small>
        ) : null}
        <div className={styles.left}>
          <span>
            {[
              unitWord(medicine.unit)[0].toUpperCase() + unitWord(medicine.unit).slice(1),
              medicine.per_pack && `${medicine.per_pack.toLocaleString('en-GB')} in a pack`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <b>
            {before === undefined
              ? '…'
              : before === null
                ? 'What is left could not be read'
                : before.total === 0
                  ? 'None left'
                  : `${countWords(before.total, medicine)} left`}
          </b>
        </div>
        {before && before.batches.length > 0 ? (
          <ul className={styles.dates}>
            {before.batches.map((one) => (
              <li key={one.expires_on ?? 'none'}>
                <span>{expiryWords(one.expires_on)}</span>
                <span>{countWords(one.remaining, medicine)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className={styles.entries}>
        {entries.map((entry, index) => (
          <ExpiryEntry
            key={entry.key}
            entry={entry}
            medicine={medicine}
            sizes={sizes}
            asks={asksIn(index)}
            onSize={setSize}
            number={entries.length > 1 ? index + 1 : null}
            onChange={(changed) =>
              setEntries(entries.map((one) => (one.key === entry.key ? changed : one)))
            }
            onRemove={
              entries.length > 1
                ? () => setEntries(entries.filter((one) => one.key !== entry.key))
                : undefined
            }
          />
        ))}

        <button
          type="button"
          className={`${styles.button} ${styles.outline} ${styles.wide}`}
          disabled={entries.length >= 20}
          onClick={() =>
            setEntries([
              ...entries,
              emptyEntry(Math.max(...entries.map((one) => one.key)) + 1, medicine),
            ])
          }
        >
          + Another expiry date
        </button>

        <button
          type="button"
          className={`${styles.button} ${styles.primary} ${styles.wide}`}
          disabled={!whole || expired}
          onClick={() => {
            setProblem(null)
            setChecking(true)
          }}
        >
          Add to store
        </button>
      </div>

      {checking ? (
        <FloatingWindow
          title={title}
          why="Check it against the packs, then confirm."
          onClose={() => (busy ? undefined : setChecking(false))}
        >
          <div className={styles.check}>
            <b>Coming in: {countWords(total, medicine)}</b>
            <ul className={styles.dates}>
              {coming.map((one) => (
                <li key={one.expires_on ?? 'none'}>
                  <span>{expiryWords(one.expires_on)}</span>
                  <span>{countWords(one.remaining, medicine)}</span>
                </li>
              ))}
            </ul>
            {before ? (
              <p className={styles.muted}>
                {before.total === 0
                  ? 'None left before.'
                  : `Left before: ${countWords(before.total, medicine)}. In the store after: ${countWords(before.total + total, medicine)}, with ${after.length} expiry ${after.length === 1 ? 'date' : 'dates'}.`}
              </p>
            ) : null}
          </div>
          {problem ? <p className={windowStyles.problem}>{problem}</p> : null}
          <div className={windowStyles.buttons}>
            <button
              type="button"
              className={windowStyles.button}
              disabled={busy}
              onClick={() => setChecking(false)}
            >
              Go back
            </button>
            <button
              type="button"
              className={`${windowStyles.button} ${windowStyles.primary}`}
              disabled={busy}
              onClick={() => void confirm()}
            >
              {busy ? 'Saving…' : 'Confirm'}
            </button>
          </div>
        </FloatingWindow>
      ) : null}
    </div>
  )
}
