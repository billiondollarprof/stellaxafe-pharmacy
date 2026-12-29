/*
 * components/options/NumberSelect.tsx: a short box to pick a number from the
 * usual ones, with "Other" to type one that is not there.
 *
 * Why: request 380 (Anthony, 2026-12-29): how many, the month and the year in
 * one short row. The quick buttons took two rows of a phone.
 *
 * Never: save anything. It hands the number (or empty) back to the form.
 */
'use client'

import { useState } from 'react'
import styles from './QuickPick.module.css'
import SearchSelect from './SearchSelect'

export default function NumberSelect({
  id,
  label,
  choices,
  value,
  onChange,
}: {
  id: string
  label: string
  choices: number[]
  value: number | null
  onChange: (value: number | null) => void
}) {
  const [typing, setTyping] = useState(value !== null && !choices.includes(value))

  if (typing)
    return (
      <input
        id={id}
        className={styles.input}
        inputMode="numeric"
        aria-label={label}
        maxLength={6}
        value={value ?? ''}
        autoFocus
        onChange={(event) => {
          const number = Number(event.target.value.replace(/[^0-9]/g, ''))
          onChange(number > 0 ? number : null)
        }}
        // Left empty: the usual numbers come back.
        onBlur={() => value === null && setTyping(false)}
      />
    )

  return (
    <SearchSelect
      id={id}
      value={value === null ? '' : String(value)}
      options={choices.map((choice) => ({
        value: String(choice),
        label: choice.toLocaleString('en-GB'),
      }))}
      searchFrom={choices.length}
      onChange={(picked) => onChange(Number(picked))}
      onOther={() => {
        onChange(null)
        setTyping(true)
      }}
      placeholder="0"
    />
  )
}
