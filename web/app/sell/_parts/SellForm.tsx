/*
 * app/sell/_parts/SellForm.tsx: one medicine for this customer: a pack, a card
 * or a single, how many, and from which expiry date.
 *
 * Why: request 384 (Anthony, 2026-12-29): the nearest expiry date is shown
 * first and ticked, "but they can decide to choose a different one". The usual
 * tills show the dates in a list too, with the expired ones crossed out.
 *
 * Never: sell an expired one, or more than the ticked dates have.
 */
'use client'

import { useState } from 'react'
import Link from 'next/link'
import styles from './sell.module.css'
import NumberSelect from '@/components/options/NumberSelect'
import Icon from '@/components/shell/Icon'
import { noteMove } from '@/lib/nav/back'
import { naira, pricesOf, sellWays, times, type SoldAs } from '@/lib/sell/prices'
import { isExpired, nearestDate, takeFrom, tapDate, type Line } from '@/lib/sell/sell'
import { wayWord } from '@/lib/stock/count-in'
import { countWords, expiryWords, type Batch, type StockMedicine } from '@/lib/stock/stock'

const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 20, 21, 24, 28, 30, 50, 100]

export default function SellForm({
  medicine,
  batches,
  pricer,
  onAdd,
}: {
  medicine: StockMedicine
  // What is left of each date, with this sale's other lines taken off.
  batches: Batch[]
  // May this person enter a price?
  // May they enter a price?
  pricer: boolean
  onAdd: (line: Omit<Line, 'key'>) => void
}) {
  const prices = pricesOf(medicine)
  const ways = sellWays(medicine)
  // A card first, then a single: what most people buy.
  const usual = (['card', 'unit', 'pack'] as SoldAs[]).find(
    (way) => prices[way] && ways.some((one) => one.way === way),
  )
  const [way, setWay] = useState<SoldAs | null>(usual ?? null)
  const [count, setCount] = useState<number | null>(1)
  // Null until the person taps one: then it is the nearest good date.
  const [tapped, setTapped] = useState<(string | null)[] | null>(null)

  // ===== 1. How many of the smallest unit, and from where =====
  const nearest = nearestDate(batches)
  const ticked = tapped ?? (nearest ? [nearest.expires_on] : [])
  const size = ways.find((one) => one.way === way)?.size ?? 0
  const needed = (count ?? 0) * size
  const { take, short } = takeFrom(batches, ticked, needed)
  const price = way ? prices[way] : null
  const ready = needed > 0 && short === 0 && price !== null
  // Another good date that has some left, to make up the number.
  const more = batches.some(
    (one) => !ticked.includes(one.expires_on) && !isExpired(one) && one.remaining > 0,
  )

  // ===== 2. The form =====
  if (!usual)
    return (
      <div className={`${styles.card} ${styles.form}`}>
        <h3>
          {medicine.name} {medicine.strength}
        </h3>
        <p className={styles.error}>It has no price yet, so it cannot be sold.</p>
        {pricer ? (
          <Link
            className={`${styles.button} ${styles.primary}`}
            href={`/medicines/?change=${medicine.id}&from=sell`}
            onClick={noteMove}
          >
            Enter the price
          </Link>
        ) : (
          <p className={styles.muted}>Ask somebody who receives stock to enter it.</p>
        )}
      </div>
    )
  return (
    <div className={`${styles.card} ${styles.form}`}>
      <span className={styles.name}>
        <h3>
          {medicine.name} {medicine.strength}
        </h3>
        {medicine.prescription_only ? (
          <small className={styles.amber}>Prescription only</small>
        ) : null}
      </span>

      <div className={styles.field} role="group" aria-label="Sell it as">
        <span className={styles.label}>Sell it as</span>
        <div className={styles.ways}>
          {ways.map((one) => {
            const word = wayWord(one.way, medicine, 1)
            return (
              <button
                key={one.way}
                type="button"
                className={styles.way}
                aria-pressed={way === one.way}
                disabled={!prices[one.way]}
                onClick={() => setWay(one.way)}
              >
                <b>{word[0].toUpperCase() + word.slice(1)}</b>
                <small>{prices[one.way] ? naira(prices[one.way]!) : 'No price'}</small>
              </button>
            )
          })}
        </div>
      </div>

      <div className={`${styles.field} ${styles.short}`}>
        <label htmlFor="sell-many">How many</label>
        <NumberSelect
          id="sell-many"
          label="How many"
          choices={NUMBERS}
          value={count}
          onChange={setCount}
        />
      </div>

      <div className={styles.field} role="group" aria-label="Expiry date">
        <span className={styles.label}>Expiry date</span>
        <div className={styles.dates}>
          {batches.map((batch) => {
            const expired = isExpired(batch)
            return (
              <button
                key={batch.expires_on ?? 'none'}
                type="button"
                role="checkbox"
                className={styles.date}
                aria-checked={!expired && ticked.includes(batch.expires_on)}
                disabled={expired || batch.remaining < 1}
                onClick={() => setTapped(tapDate(batches, ticked, batch.expires_on, needed))}
              >
                <span className={styles.box} aria-hidden="true">
                  {ticked.includes(batch.expires_on) ? <Icon name="check" size={14} /> : null}
                </span>
                <span className={styles.name}>
                  <b>{expiryWords(batch.expires_on)}</b>
                  <small>
                    {expired
                      ? 'Expired'
                      : batch.remaining < 1
                        ? 'All in this sale'
                        : `${countWords(batch.remaining, medicine)} left`}
                  </small>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {needed > 0 && ticked.length === 0 ? (
        <p className={styles.error}>Tick an expiry date.</p>
      ) : short > 0 ? (
        <p className={styles.error}>
          {short.toLocaleString('en-GB')} {wayWord('unit', medicine, short)} short.{' '}
          {more ? 'Tick another date as well, or sell fewer.' : 'Sell fewer.'}
        </p>
      ) : null}
      {ready ? (
        <p className={styles.total}>
          <span>Price</span>
          <span>{naira(times(price, count!))}</span>
        </p>
      ) : null}
      <button
        type="button"
        className={`${styles.button} ${styles.primary}`}
        disabled={!ready}
        onClick={() => onAdd({ medicineId: medicine.id, way: way!, count: count!, take })}
      >
        Add to the sale
      </button>
    </div>
  )
}
