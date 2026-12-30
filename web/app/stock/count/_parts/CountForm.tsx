/*
 * app/stock/count/_parts/CountForm.tsx: each expiry date with what the app
 * says, how many are really there, why, and the check before Confirm.
 *
 * Why: Anthony, 2026-12-29 (request 374): stock is counted against the system.
 * The boxes start at what the app says, so only a wrong one is touched. A
 * date the app does not have is added as in Receive stock.
 *
 * Never: save without the window that shows what is missing or found.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import ExpiryEntry, { countOf, dateOf, emptyEntry, type Entry } from '../../in/_parts/ExpiryEntry'
import { useSizes } from '../../in/_parts/useSizes'
import styles from '../../_parts/stock.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import NumberSelect from '@/components/options/NumberSelect'
import SearchSelect from '@/components/options/SearchSelect'
import { unitWord } from '@/lib/medicines/medicines'
import {
  differenceWords,
  joinCount,
  REASONS,
  setStock,
  splitCount,
  type Change,
  type InPacks,
  type PastChange,
} from '@/lib/stock/count-shelf'
import { countWords, daysLeft, expiryWords, type InStore } from '@/lib/stock/stock'
import { HOSPITAL_TIME_ZONE } from '@/lib/time/zone'

const USUAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 24, 30, 40, 50, 60, 70, 80, 90, 100]

const big = (words: string) => words[0].toUpperCase() + words.slice(1)
const when = (moment: string) =>
  new Date(moment).toLocaleString('en-GB', {
    timeZone: HOSPITAL_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function CountForm({
  client,
  store,
  past,
  reasons,
  onSaved,
}: {
  client: SupabaseClient
  store: InStore
  past: PastChange[]
  reasons: string[]
  onSaved: (words: string) => void
}) {
  const { medicine, batches } = store
  const title = `${medicine.name} ${medicine.strength ?? ''}`.trim()
  const packSize = medicine.per_pack
  const inPacks = (packSize ?? 0) > 1
  const units = unitWord(medicine.unit, 2)
  const overLabel = inPacks ? `Loose ${units}` : `${big(units)} there`

  const [counted, setCounted] = useState<InPacks[]>(
    batches.map((one) => splitCount(one.remaining, packSize)),
  )
  const [found, setFound] = useState<Entry[]>([])
  const { sizes, packsInCarton, asksIn, setSize, remember } = useSizes(medicine, found)
  const [why, setWhy] = useState(REASONS[0])
  // The box to type another reason is open.
  const [typing, setTyping] = useState(false)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // ===== 1. What changes =====
  const changes: Change[] = [
    ...batches.map((one, index) => ({
      expires_on: one.expires_on,
      was: one.remaining,
      now_is: joinCount(counted[index], packSize),
    })),
    ...found.map((one) => ({
      expires_on: dateOf(one) ?? null,
      was: 0,
      now_is: countOf(one, sizes),
    })),
  ]
  const foundWhole = found.every((one) => {
    const date = dateOf(one)
    return date !== undefined && countOf(one, sizes) > 0 && (date === null || daysLeft(date) >= 0)
  })
  const sameDate = foundWhole && new Set(changes.map((one) => one.expires_on)).size < changes.length
  const ready = foundWhole && !sameDate && why.trim().length >= 2
  const was = changes.reduce((sum, one) => sum + one.was, 0)
  const now = changes.reduce((sum, one) => sum + one.now_is, 0)

  function change(index: number, parts: Partial<InPacks>) {
    setCounted(counted.map((one, at) => (at === index ? { ...one, ...parts } : one)))
  }

  // ===== 2. Confirm =====
  async function confirm() {
    setBusy(true)
    setProblem(null)
    const failed = await setStock(client, medicine.id, changes, why.trim())
    if (!failed) await remember(client, medicine.id)
    setBusy(false)
    if (failed) setProblem(failed)
    else onSaved(`Saved. ${title}: ${now === 0 ? 'none' : countWords(now, medicine)} in the store.`)
  }

  // ===== 3. The screen =====
  // The usual numbers, with the one the app has now among them.
  const choices = (one: number, below = Infinity) =>
    [...new Set([...USUAL, one])].filter((n) => n < below || n === one).sort((a, b) => a - b)

  return (
    <div className={styles.stockIn}>
      <div className={styles.card}>
        <h3>{title}</h3>
        <div className={styles.left}>
          <span>The app says</span>
          <b>{countWords(store.total, medicine)}</b>
        </div>
        {past.length > 0 ? (
          <>
            <span className={styles.label}>Last changes</span>
            <ul className={styles.dates}>
              {past.map((one) => (
                <li key={one.id}>
                  <span className={styles.name}>
                    <span>
                      {expiryWords(one.expires_on)}: {differenceWords(one, medicine)}
                    </span>
                    <small>
                      {one.reason} · {one.who} · {when(one.created_at)}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      <div className={styles.entries}>
        {batches.map((one, index) => {
          const line = changes[index]
          return (
            <div key={one.expires_on ?? 'none'} className={styles.card}>
              <div className={styles.name}>
                <h3>{expiryWords(one.expires_on)}</h3>
                <span className={styles.muted}>
                  The app says {countWords(one.remaining, medicine)}
                </span>
              </div>
              <div className={styles.three}>
                {inPacks ? (
                  <div className={styles.field}>
                    <label htmlFor={`packs-${index}`}>Packs there</label>
                    <NumberSelect
                      id={`packs-${index}`}
                      label="Packs there"
                      choices={choices(splitCount(one.remaining, packSize).packs)}
                      value={counted[index].packs}
                      onChange={(packs) => change(index, { packs: packs ?? 0 })}
                    />
                  </div>
                ) : null}
                <div className={styles.field}>
                  <label htmlFor={`over-${index}`}>{overLabel}</label>
                  <NumberSelect
                    id={`over-${index}`}
                    label={overLabel}
                    choices={choices(
                      splitCount(one.remaining, packSize).over,
                      inPacks ? packSize! : undefined,
                    )}
                    value={counted[index].over}
                    onChange={(over) => change(index, { over: over ?? 0 })}
                  />
                </div>
              </div>
              {line.now_is !== line.was ? (
                <p className={styles.sum}>{differenceWords(line, medicine)}</p>
              ) : null}
            </div>
          )
        })}

        {found.map((entry, index) => (
          <ExpiryEntry
            key={entry.key}
            entry={entry}
            medicine={medicine}
            sizes={sizes}
            packsInCarton={packsInCarton}
            asks={asksIn(index)}
            onSize={setSize}
            number={batches.length + index + 1}
            onChange={(changed) =>
              setFound(found.map((one) => (one.key === entry.key ? changed : one)))
            }
            onRemove={() => setFound(found.filter((one) => one.key !== entry.key))}
          />
        ))}
        {sameDate ? (
          <p className={styles.error}>That date is already above. Change its number there.</p>
        ) : null}
        <button
          type="button"
          className={`${styles.button} ${styles.outline} ${styles.wide}`}
          disabled={found.length >= 10}
          onClick={() =>
            setFound([
              ...found,
              emptyEntry(Math.max(0, ...found.map((one) => one.key)) + 1, medicine),
            ])
          }
        >
          + Another expiry date
        </button>

        {/* ===== 4. Why ===== */}
        <div className={styles.card}>
          <div className={styles.field} role="group" aria-label="Why?">
            <label htmlFor="why">Why?</label>
            {typing ? (
              <input
                id="why"
                className={styles.input}
                maxLength={80}
                placeholder="Type the reason"
                value={why}
                autoFocus
                onChange={(event) => setWhy(event.target.value)}
                onBlur={() => {
                  if (why.trim()) return
                  setWhy(REASONS[0])
                  setTyping(false)
                }}
              />
            ) : reasons.length > 7 ? (
              <SearchSelect
                id="why"
                value={why}
                options={reasons.map((one) => ({ value: one, label: one }))}
                onChange={setWhy}
                onOther={(typed) => {
                  setWhy(typed)
                  setTyping(true)
                }}
              />
            ) : (
              <div className={styles.chips} id="why">
                {reasons.map((one) => (
                  <button
                    key={one}
                    type="button"
                    className={styles.chip}
                    aria-pressed={why === one}
                    onClick={() => setWhy(one)}
                  >
                    {one}
                  </button>
                ))}
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    setWhy('')
                    setTyping(true)
                  }}
                >
                  Other
                </button>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className={`${styles.button} ${styles.primary} ${styles.wide}`}
          disabled={!ready}
          onClick={() => {
            setProblem(null)
            setChecking(true)
          }}
        >
          Save the count
        </button>
      </div>

      {checking ? (
        <FloatingWindow
          title={title}
          why={`${why.trim()}. Your name goes on the record with it.`}
          onClose={() => (busy ? undefined : setChecking(false))}
        >
          <div className={styles.check}>
            <b>
              {now === was
                ? `All there: ${countWords(now, medicine)}`
                : `${countWords(was, medicine)} becomes ${now === 0 ? 'none' : countWords(now, medicine)}`}
            </b>
            <ul className={styles.dates}>
              {changes.map((one, index) => (
                <li key={index}>
                  <span>{expiryWords(one.expires_on)}</span>
                  <span>{differenceWords(one, medicine)}</span>
                </li>
              ))}
            </ul>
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
