/*
 * components/options/QuickPick.tsx: up to 8 quick buttons to pick a
 * number, with "Other" to type one that is missing, and "Not known" where
 * not knowing is allowed (a pack size; never how many came in).
 *
 * Why: Rhema's rule, pick never type (Anthony, 2026-11-26): "Up to 8
 * choices: quick buttons... Other is always there." Card and pack sizes are
 * usually one of a few numbers, so one tap sets them.
 *
 * Never: save anything. It hands the number (or empty) back to the form.
 */
'use client'

import { useState } from 'react'
import styles from './QuickPick.module.css'

// ===== 1. The buttons =====
export default function QuickPick({
  label,
  choices,
  value,
  onChange,
  notKnown = true,
}: {
  label: string
  choices: number[]
  value: number | null
  onChange: (value: number | null) => void
  notKnown?: boolean
}) {
  const typedBefore = value !== null && !choices.includes(value)
  const [typing, setTyping] = useState(typedBefore)
  const [typed, setTyped] = useState(typedBefore ? String(value) : '')

  // ===== 2. Other: a number box, kept only when it is a whole number =====
  function typedChange(words: string) {
    setTyped(words)
    const number = Number(words)
    onChange(Number.isInteger(number) && number > 0 ? number : null)
  }

  return (
    <div className={styles.pick} role="group" aria-label={label}>
      <span className={styles.pickLabel}>{label}</span>
      <div className={styles.pickButtons}>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            className={styles.chip}
            aria-pressed={!typing && value === choice}
            onClick={() => {
              setTyping(false)
              onChange(choice)
            }}
          >
            {choice}
          </button>
        ))}
        <button
          type="button"
          className={styles.chip}
          aria-pressed={typing}
          onClick={() => {
            setTyping(true)
            onChange(null)
            setTyped('')
          }}
        >
          Other
        </button>
        {notKnown ? (
          <button
            type="button"
            className={styles.chip}
            aria-pressed={!typing && value === null}
            onClick={() => {
              setTyping(false)
              onChange(null)
            }}
          >
            Not known
          </button>
        ) : null}
      </div>
      {typing ? (
        <input
          className={styles.input}
          inputMode="numeric"
          aria-label={`${label}, other`}
          placeholder="Type the number"
          value={typed}
          onChange={(event) => typedChange(event.target.value.replace(/[^0-9]/g, ''))}
          autoFocus
        />
      ) : null}
    </div>
  )
}
