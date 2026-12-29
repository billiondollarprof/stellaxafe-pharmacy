/*
 * app/stock/in/_parts/ExpiryEntry.tsx: one expiry date, how it came (packs,
 * cards, tablets, cartons) and how many.
 *
 * Why: request 374 (Anthony, 2026-12-29): 3 packs of one medicine, 2 with the
 * same date and 1 with another, are two entries. Request 380, the same day,
 * the picture he agreed: how it came, then one short row of how many, month
 * and year, then the total in plain words.
 *
 * Never: guess a date or a size. Until they are picked there is no total.
 */
'use client'

import { useState } from 'react'
import styles from '../../_parts/stock.module.css'
import NumberSelect from '@/components/options/NumberSelect'
import QuickPick from '@/components/options/QuickPick'
import SearchSelect from '@/components/options/SearchSelect'
import { hospitalDay } from '@/lib/time/zone'
import {
  cartonHolds,
  sizeOf,
  usualWay,
  waysToCount,
  wayWord,
  type Sizes,
  type Way,
} from '@/lib/stock/count-in'
import { daysLeft, exactDay, expiryWords, lastDay, type StockMedicine } from '@/lib/stock/stock'

// ===== 1. What one entry holds =====
export type Entry = {
  key: number
  // A supply with no date on it.
  noDate: boolean
  month: number | null
  year: number | null
  day: number | null
  way: Way
  number: number | null
}

export function emptyEntry(key: number, medicine: StockMedicine): Entry {
  return {
    key,
    noDate: false,
    month: null,
    year: null,
    day: null,
    way: usualWay(medicine),
    number: null,
  }
}

// undefined: not picked yet. null: this supply has no date.
export function dateOf(entry: Entry): string | null | undefined {
  if (entry.noDate) return null
  if (!entry.month || !entry.year) return undefined
  if (!entry.day) return lastDay(entry.year, entry.month)
  return exactDay(entry.year, entry.month, entry.day)
}

// In the smallest unit. 0: the number or the size is not known yet.
export function countOf(entry: Entry, sizes: Sizes): number {
  return (entry.number ?? 0) * (sizeOf(entry.way, sizes) ?? 0)
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
].map((name, index) => ({
  value: String(index + 1),
  // A pack prints 06 or JUN, so both are there. Short, to fit a phone.
  label: `${String(index + 1).padStart(2, '0')} ${name.slice(0, 3)}`,
}))
const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 24, 30, 40, 50, 100, 200, 500, 1000]
// The usual sizes to pick, when one is asked.
const USUAL = { card: [4, 6, 10, 12, 14], pack: [10, 20, 30, 50, 100], carton: [10, 12, 20, 50] }

// ===== 2. The entry =====
export default function ExpiryEntry({
  entry,
  medicine,
  sizes,
  asks,
  number,
  onChange,
  onSize,
  onRemove,
}: {
  entry: Entry
  medicine: StockMedicine
  sizes: Sizes
  // The sizes to ask for here, because nobody has entered them yet.
  asks: Exclude<Way, 'unit'>[]
  // Its place in the list, when there is more than one.
  number: number | null
  onChange: (entry: Entry) => void
  onSize: (which: Exclude<Way, 'unit'>, size: number | null) => void
  onRemove?: () => void
}) {
  const [showDay, setShowDay] = useState(false)
  const thisYear = Number(hospitalDay(new Date()).slice(0, 4))
  const date = dateOf(entry)
  const expired = Boolean(date) && daysLeft(date!) < 0
  const count = countOf(entry, sizes)
  // Only days that month has, so 31 June cannot be picked.
  const daysInMonth =
    entry.month && entry.year ? Number(lastDay(entry.year, entry.month).slice(8)) : 31

  // A day the new month does not have goes back to "no day".
  function setDate(changed: Partial<Entry>) {
    const next = { ...entry, ...changed }
    if (next.day && next.month && next.year) {
      if (next.day > Number(lastDay(next.year, next.month).slice(8))) next.day = null
    }
    onChange(next)
  }

  // "5 packs = 500 tablets, June 2028"
  function total(): string {
    const came = `${entry.number!.toLocaleString('en-GB')} ${wayWord(entry.way, medicine, entry.number!)}`
    const inAll = `${count.toLocaleString('en-GB')} ${wayWord('unit', medicine, count)}`
    return [entry.way === 'unit' ? came : `${came} = ${inAll}`, date && expiryWords(date)]
      .filter(Boolean)
      .join(', ')
  }

  return (
    <div className={styles.card}>
      {number ? (
        <div className={styles.entryTop}>
          <h3>Expiry date {number}</h3>
          <button
            type="button"
            className={`${styles.button} ${styles.small}`}
            aria-label={`Remove expiry date ${number}`}
            onClick={onRemove}
          >
            Remove
          </button>
        </div>
      ) : null}

      {/* ===== 3. How it came ===== */}
      <div className={styles.field} role="group" aria-label="How did it come?">
        <span className={styles.label}>How did it come?</span>
        <div className={styles.chips}>
          {waysToCount(medicine).map((way) => {
            const word = wayWord(way, medicine)
            return (
              <button
                key={way}
                type="button"
                className={styles.chip}
                aria-pressed={entry.way === way}
                onClick={() => onChange({ ...entry, way })}
              >
                {word[0].toUpperCase() + word.slice(1)}
              </button>
            )
          })}
        </div>
      </div>
      {asks.map((which) => (
        <QuickPick
          key={which}
          label={`How many ${wayWord(which === 'carton' ? cartonHolds(medicine) : 'unit', medicine)} are in 1 ${which}?`}
          choices={USUAL[which]}
          value={
            which === 'carton' && cartonHolds(medicine) === 'pack'
              ? sizes.carton && sizes.pack
                ? sizes.carton / sizes.pack
                : null
              : sizes[which]
          }
          onChange={(size) => onSize(which, size)}
          notKnown={false}
        />
      ))}

      {/* ===== 4. How many, and its date, in one row ===== */}
      {medicine.kind === 'supply' ? (
        <label className={styles.tick}>
          <input
            type="checkbox"
            checked={entry.noDate}
            onChange={(event) => onChange({ ...entry, noDate: event.target.checked })}
          />
          It has no expiry date
        </label>
      ) : null}
      <div className={styles.three}>
        <div className={styles.field}>
          <label htmlFor={`many-${entry.key}`}>How many</label>
          <NumberSelect
            id={`many-${entry.key}`}
            label="How many"
            choices={NUMBERS}
            value={entry.number}
            onChange={(picked) => onChange({ ...entry, number: picked })}
          />
        </div>
        {entry.noDate ? null : (
          <>
            <div className={styles.field}>
              <label htmlFor={`month-${entry.key}`}>Expiry month</label>
              <SearchSelect
                id={`month-${entry.key}`}
                value={entry.month ? String(entry.month) : ''}
                options={MONTHS}
                searchFrom={12}
                onChange={(value) => setDate({ month: Number(value) })}
                placeholder="Pick"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={`year-${entry.key}`}>Year</label>
              <SearchSelect
                id={`year-${entry.key}`}
                value={entry.year ? String(entry.year) : ''}
                // The store takes nothing dated more than 15 years ahead.
                options={Array.from({ length: 15 }, (_, more) => String(thisYear + more)).map(
                  (year) => ({ value: year, label: year }),
                )}
                searchFrom={15}
                onChange={(value) => setDate({ year: Number(value) })}
                placeholder="Pick"
              />
            </div>
          </>
        )}
      </div>

      {/* Most packs show a month and a year. The day is for one that shows it,
          so nothing is kept past its day. */}
      {entry.noDate ? null : showDay || entry.day ? (
        <div className={styles.three}>
          <div className={styles.field}>
            <label htmlFor={`day-${entry.key}`}>Day</label>
            <SearchSelect
              id={`day-${entry.key}`}
              value={entry.day ? String(entry.day) : 'none'}
              options={[
                { value: 'none', label: 'No day' },
                ...Array.from({ length: daysInMonth }, (_, index) => ({
                  value: String(index + 1),
                  label: String(index + 1),
                })),
              ]}
              searchFrom={32}
              onChange={(value) => setDate({ day: value === 'none' ? null : Number(value) })}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`${styles.button} ${styles.small} ${styles.addDay}`}
          onClick={() => setShowDay(true)}
        >
          The pack shows a day too
        </button>
      )}

      {/* ===== 5. The total, in plain words ===== */}
      {expired ? (
        <p className={styles.error}>This one has already expired. Do not put it in the store.</p>
      ) : count > 0 ? (
        <p className={styles.sum}>{total()}</p>
      ) : null}
    </div>
  )
}
