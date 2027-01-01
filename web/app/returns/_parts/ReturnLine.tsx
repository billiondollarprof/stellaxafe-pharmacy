/*
 * app/returns/_parts/ReturnLine.tsx: one medicine of the sale: does it come
 * back, how many, why, and where it goes.
 *
 * Why: request 390. "Do not sell again" is chosen first, so nothing goes back
 * on the shelf by accident. Going back, it needs the expiry date that is on it.
 *
 * Never: save anything. It hands the choice back to the form.
 */
'use client'

import { useState } from 'react'
import styles from './returns.module.css'
import NumberSelect from '@/components/options/NumberSelect'
import pickStyles from '@/components/options/QuickPick.module.css'
import SearchSelect from '@/components/options/SearchSelect'
import Icon from '@/components/shell/Icon'
import { lineName, type Sale, type SoldLine } from '@/lib/sell/history'
import { soldWords } from '@/lib/sell/receipt'
import { freshChoice, leftOf, weigh, type Choice } from '@/lib/sell/returns'
import { isExpired, tapDate } from '@/lib/sell/sell'
import { wayWord } from '@/lib/stock/count-in'
import { expiryWords } from '@/lib/stock/stock'

// More reasons than this go in a list with a search box.
const BUTTONS = 8

function Tick({
  words,
  small,
  on,
  disabled = false,
  onTap,
}: {
  words: string
  small: string
  on: boolean
  disabled?: boolean
  onTap: () => void
}) {
  return (
    <button
      type="button"
      role="checkbox"
      className={styles.tick}
      aria-checked={on}
      disabled={disabled}
      onClick={onTap}
    >
      <span className={styles.box} aria-hidden="true">
        {on ? <Icon name="check" size={14} /> : null}
      </span>
      <span className={styles.name}>
        <b>{words}</b>
        <small>{small}</small>
      </span>
    </button>
  )
}

export default function ReturnLine({
  sale,
  line,
  reasons,
  choice,
  onChange,
}: {
  sale: Sale
  line: SoldLine
  reasons: string[]
  // Undefined: this one is not coming back.
  choice: Choice | undefined
  onChange: (choice: Choice | undefined) => void
}) {
  const [typing, setTyping] = useState(false)
  const left = leftOf(sale, line)
  const unit = line.medicine ?? { unit: 'piece' as const }
  const sold = soldWords({ way: line.sold_as, count: line.count, price: line.price }, unit)
  const head = (
    <Tick
      words={lineName(line)}
      small={
        left === 0
          ? 'All of it was returned'
          : left < line.count
            ? `${sold} · ${line.count - left} returned already`
            : sold
      }
      on={Boolean(choice)}
      disabled={left === 0}
      onTap={() => onChange(choice ? undefined : freshChoice())}
    />
  )
  if (!choice) return head

  const { units, dates, shelf, toShelf, ticked, short } = weigh(sale, line, choice)
  const change = (next: Partial<Choice>) => onChange({ ...choice, ...next })
  const tooMany = choice.count !== null && choice.count > left

  return (
    <div className={styles.card}>
      {head}

      {/* ===== 1. How many ===== */}
      {left > 1 ? (
        <div className={`${styles.field} ${styles.short}`}>
          <label className={styles.label} htmlFor={`many-${line.id}`}>
            How many {wayWord(line.sold_as, unit, 2)}
          </label>
          <NumberSelect
            id={`many-${line.id}`}
            label="How many"
            choices={Array.from({ length: Math.min(left, 100) }, (_, index) => index + 1)}
            value={choice.count}
            onChange={(count) => change({ count, ticked: null })}
          />
        </div>
      ) : null}
      {tooMany ? <p className={styles.error}>Only {left} can come back.</p> : null}

      {/* ===== 2. Why ===== */}
      <div className={styles.field} role="group" aria-label="Why">
        <span className={styles.label}>Why</span>
        {reasons.length > BUTTONS && !typing ? (
          <SearchSelect
            id={`why-${line.id}`}
            value={choice.reason}
            options={reasons.map((one) => ({ value: one, label: one }))}
            placeholder="Choose the reason"
            onChange={(reason) => change({ reason })}
            onOther={(reason) => {
              setTyping(true)
              change({ reason })
            }}
          />
        ) : reasons.length <= BUTTONS ? (
          <div className={pickStyles.pickButtons}>
            {reasons.map((one) => (
              <button
                key={one}
                type="button"
                className={pickStyles.chip}
                aria-pressed={!typing && choice.reason === one}
                onClick={() => {
                  setTyping(false)
                  change({ reason: one })
                }}
              >
                {one}
              </button>
            ))}
            <button
              type="button"
              className={pickStyles.chip}
              aria-pressed={typing}
              onClick={() => {
                setTyping(true)
                change({ reason: '' })
              }}
            >
              Other
            </button>
          </div>
        ) : null}
        {typing ? (
          <input
            className={pickStyles.input}
            aria-label="The reason"
            placeholder="Type the reason"
            maxLength={80}
            autoFocus
            value={choice.reason}
            onChange={(event) => change({ reason: event.target.value })}
            // Left empty: the list comes back.
            onBlur={() => !choice.reason.trim() && setTyping(false)}
          />
        ) : null}
      </div>

      {/* ===== 3. Where it goes ===== */}
      <div className={styles.field} role="group" aria-label="Where it goes">
        <span className={styles.label}>Where it goes</span>
        <div className={styles.two}>
          <button
            type="button"
            className={styles.way}
            aria-pressed={!toShelf}
            onClick={() => change({ toShelf: false })}
          >
            Do not sell again
          </button>
          <button
            type="button"
            className={styles.way}
            aria-pressed={toShelf}
            disabled={!shelf}
            onClick={() => change({ toShelf: true })}
          >
            Back on the shelf
          </button>
        </div>
      </div>

      {/* ===== 4. Its expiry date, only when it was sold with more than one ===== */}
      {toShelf && dates.length === 1 ? (
        <p className={styles.muted}>
          {dates[0].expires_on
            ? `Expiry date: ${expiryWords(dates[0].expires_on)}`
            : 'No expiry date'}
        </p>
      ) : null}
      {toShelf && dates.length > 1 ? (
        <div className={styles.field} role="group" aria-label="Which date is on it?">
          <span className={styles.label}>Which date is on it?</span>
          <div className={styles.dates}>
            {dates.map((one) => (
              <Tick
                key={one.expires_on ?? 'none'}
                words={expiryWords(one.expires_on)}
                small={
                  isExpired(one)
                    ? 'Expired'
                    : `${one.remaining.toLocaleString('en-GB')} ${wayWord('unit', unit, one.remaining)} sold with it`
                }
                on={ticked.includes(one.expires_on)}
                disabled={isExpired(one)}
                onTap={() => change({ ticked: tapDate(dates, ticked, one.expires_on, units) })}
              />
            ))}
          </div>
          {ticked.length > 0 && short > 0 ? (
            <p className={styles.error}>Tick the other date as well, or return fewer.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
