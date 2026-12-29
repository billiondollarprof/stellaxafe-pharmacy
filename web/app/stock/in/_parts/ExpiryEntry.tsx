/*
 * app/stock/in/_parts/ExpiryEntry.tsx: one expiry date and how many came in
 * with it.
 *
 * Why: request 374 (Anthony, 2026-12-29): 3 packs of one medicine, 2 with the
 * same date and 1 with another, are two entries. Pick, never type: the month
 * and day from a list, the year and the number from buttons.
 *
 * Never: guess a date. Until the month and year are picked there is none.
 */
'use client'

import styles from '../../_parts/stock.module.css'
import QuickPick from '@/components/options/QuickPick'
import SearchSelect from '@/components/options/SearchSelect'
import { hospitalDay } from '@/lib/time/zone'
import {
  countWords,
  daysLeft,
  exactDay,
  lastDay,
  waysToCount,
  type CountIn,
  type StockMedicine,
} from '@/lib/stock/stock'

// ===== 1. What one entry holds =====
export type Entry = {
  key: number
  // A supply with no date on it.
  noDate: boolean
  month: number | null
  year: number | null
  day: number | null
  countIn: CountIn
  number: number | null
}

export function emptyEntry(key: number, medicine: StockMedicine): Entry {
  return {
    key,
    noDate: false,
    month: null,
    year: null,
    day: null,
    countIn: waysToCount(medicine)[0],
    number: null,
  }
}

// undefined: not picked yet. null: this supply has no date.
export function dateOf(entry: Entry): string | null | undefined {
  if (entry.noDate) return null
  if (!entry.month || !entry.year || entry.year < 2000 || entry.year > 2100) return undefined
  if (!entry.day) return lastDay(entry.year, entry.month)
  return exactDay(entry.year, entry.month, entry.day)
}

export function countOf(entry: Entry): number {
  return (entry.number ?? 0) * entry.countIn.size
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
  // A pack prints 06 or JUN, so both are there. Short, to fit half a phone.
  label: `${String(index + 1).padStart(2, '0')} ${name.slice(0, 3)}`,
  also: [name],
}))
const NUMBERS = [1, 2, 3, 4, 5, 10, 20]

// ===== 2. The entry =====
export default function ExpiryEntry({
  entry,
  medicine,
  number,
  onChange,
  onRemove,
}: {
  entry: Entry
  medicine: StockMedicine
  // Its place in the list, when there is more than one.
  number: number | null
  onChange: (entry: Entry) => void
  onRemove?: () => void
}) {
  const thisYear = Number(hospitalDay(new Date()).slice(0, 4))
  const years = [0, 1, 2, 3, 4, 5].map((more) => thisYear + more)
  const ways = waysToCount(medicine)
  const date = dateOf(entry)
  const expired = Boolean(date) && daysLeft(date!) < 0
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

  return (
    <div className={styles.card}>
      <div className={styles.entryTop}>
        <h3>{number ? `Expiry date ${number}` : 'Expiry date'}</h3>
        {onRemove ? (
          <button
            type="button"
            className={`${styles.button} ${styles.small}`}
            aria-label={`Remove expiry date ${number}`}
            onClick={onRemove}
          >
            Remove
          </button>
        ) : null}
      </div>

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

      {entry.noDate ? null : (
        <>
          <div className={styles.two}>
            <div className={styles.field}>
              <label htmlFor={`month-${entry.key}`}>Month</label>
              <SearchSelect
                id={`month-${entry.key}`}
                value={entry.month ? String(entry.month) : ''}
                options={MONTHS}
                searchFrom={12}
                onChange={(value) => setDate({ month: Number(value) })}
                placeholder="Choose"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={`day-${entry.key}`}>Day, if shown</label>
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
                focusSearch={false}
                onChange={(value) => setDate({ day: value === 'none' ? null : Number(value) })}
              />
            </div>
          </div>
          <QuickPick
            label="Year"
            choices={years}
            value={entry.year}
            onChange={(year) => setDate({ year })}
            notKnown={false}
          />
          {expired ? (
            <p className={styles.error}>
              This one has already expired. Do not put it in the store.
            </p>
          ) : null}
        </>
      )}

      {ways.length > 1 ? (
        <div className={styles.field} role="group" aria-label="Count in">
          <span className={styles.label}>Count in</span>
          <div className={styles.chips}>
            {ways.map((way) => (
              <button
                key={way.label}
                type="button"
                className={styles.chip}
                aria-pressed={entry.countIn.label === way.label}
                onClick={() => onChange({ ...entry, countIn: way })}
              >
                {way.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <QuickPick
        label={`How many ${entry.countIn.label.toLowerCase()} came in`}
        choices={NUMBERS}
        value={entry.number}
        onChange={(picked) => onChange({ ...entry, number: picked })}
        notKnown={false}
      />
      {entry.number && entry.countIn.size > 1 ? (
        <p className={styles.muted}>
          {countWords(countOf(entry), { ...medicine, per_pack: null })} in all
        </p>
      ) : null}
    </div>
  )
}
