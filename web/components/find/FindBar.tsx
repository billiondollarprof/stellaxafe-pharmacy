/*
 * components/find/FindBar.tsx: the search box with Scan and Speak under it,
 * the same on every screen where a medicine is found.
 *
 * Why: request 305: "Three ways to find a medicine, everywhere". A scanner
 * plugged into the computer works too, with nothing to press.
 *
 * Never: decide what happens with the medicine. The screen does that.
 */
'use client'

import { useRef, useState } from 'react'
import ScanWindow from './ScanWindow'
import SpeakWindow from './SpeakWindow'
import styles from './find.module.css'
import Icon from '@/components/shell/Icon'
import type { Sayable } from '@/lib/find/heard'
import { usePluggedScanner } from '@/lib/find/usePluggedScanner'

export default function FindBar<T extends Sayable>({
  label,
  placeholder,
  typed,
  onType,
  lines,
  onSaid,
  onCode,
}: {
  label: string
  placeholder: string
  typed: string
  onType: (typed: string) => void
  // What can be found by speaking.
  lines: T[]
  onSaid: (line: T) => void
  // Any barcode, known or new.
  onCode: (code: string) => void
}) {
  const box = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<'scan' | 'speak' | null>(null)
  function found(code: string) {
    setOpen(null)
    onType('')
    onCode(code)
  }
  usePluggedScanner(box, found)

  return (
    <div className={styles.bar}>
      <input
        ref={box}
        className={styles.box}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={typed}
        onChange={(event) => onType(event.target.value)}
      />
      <button type="button" className={styles.way} onClick={() => setOpen('scan')}>
        <Icon name="barcode" size={20} />
        Scan
      </button>
      <button type="button" className={styles.way} onClick={() => setOpen('speak')}>
        <Icon name="mic" size={20} />
        Speak
      </button>
      {open === 'scan' ? <ScanWindow onCode={found} onClose={() => setOpen(null)} /> : null}
      {open === 'speak' ? (
        <SpeakWindow
          lines={lines}
          onClose={() => setOpen(null)}
          onPick={(line) => {
            setOpen(null)
            onSaid(line)
          }}
          onSearch={(words) => {
            setOpen(null)
            onType(words)
          }}
        />
      ) : null}
    </div>
  )
}
