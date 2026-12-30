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
 * A price nobody has entered is asked here too, once (request 374). The admin
 * and the pharmacist change one later, in Medicines.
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
import { useSizes } from './useSizes'
import styles from '../../_parts/stock.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import PriceBoxes, { priceProblem, type TypedPrices } from '@/components/prices/PriceBoxes'
import { addFromBigList } from '@/lib/medicines/big-list'
import { teachBarcode, unitWord } from '@/lib/medicines/medicines'
import { naira, pricesOf, readPrice, savePrices, sellWays, type SoldAs } from '@/lib/sell/prices'
import { wayWord } from '@/lib/stock/count-in'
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
  barcode,
  onSaved,
}: {
  client: SupabaseClient
  medicine: Picked
  // A new barcode to keep with it, or null.
  barcode: string | null
  onSaved: (words: string) => void
}) {
  // undefined: still being read. null: it could not be read.
  const [before, setBefore] = useState<InStore | null | undefined>(undefined)
  const [entries, setEntries] = useState<Entry[]>([emptyEntry(1, medicine)])
  const { sizes, packsInCarton, asksIn, setSize, remember } = useSizes(medicine, entries)
  const [prices, setPrices] = useState<TypedPrices>({})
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

  // The prices nobody has entered yet. Left empty, they are asked next time.
  const known = pricesOf(medicine)
  const noPrice = sellWays(medicine, sizes)
    .map((one) => one.way)
    .filter((way) => !known[way])
  const newPrices = Object.fromEntries(
    noPrice.map((way) => [way, readPrice(prices[way] ?? '')]).filter(([, price]) => price),
  ) as Partial<Record<SoldAs, number>>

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
    if (failed) {
      setBusy(false)
      setProblem(failed)
      return
    }
    await remember(client, id)
    // The stock is in. A barcode that was not kept is only scanned again.
    const taught = barcode ? await teachBarcode(client, id, barcode) : null
    const unpriced = await savePrices(client, id, newPrices)
    setBusy(false)
    onSaved(
      `${title}: ${countWords(total, medicine)} added to the store.` +
        (taught && typeof taught !== 'string' ? ' The barcode was not kept. Scan it again.' : '') +
        (unpriced ? ' The price was not kept. Enter it next time.' : ''),
    )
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

      {barcode ? (
        <p className={styles.good} role="status">
          New barcode {barcode}. It is kept with {title} when you confirm.
        </p>
      ) : null}

      <div className={styles.entries}>
        {entries.map((entry, index) => (
          <ExpiryEntry
            key={entry.key}
            entry={entry}
            medicine={medicine}
            sizes={sizes}
            packsInCarton={packsInCarton}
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

        {noPrice.length > 0 ? (
          <div className={styles.card} role="group" aria-label="Selling price">
            <h3>Selling price</h3>
            <PriceBoxes medicine={medicine} ways={noPrice} typed={prices} onType={setPrices} />
          </div>
        ) : null}

        <button
          type="button"
          className={`${styles.button} ${styles.primary} ${styles.wide}`}
          disabled={!whole || expired || priceProblem(prices)}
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
            {Object.keys(newPrices).length > 0 ? (
              <p className={styles.muted}>
                Sells at{' '}
                {noPrice
                  .filter((way) => newPrices[way])
                  .map((way) => `${naira(newPrices[way]!)} a ${wayWord(way, medicine, 1)}`)
                  .join(', ')}
                .
              </p>
            ) : null}
            {barcode ? (
              <p className={styles.muted}>
                Barcode {barcode} will open {title} from now on.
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
