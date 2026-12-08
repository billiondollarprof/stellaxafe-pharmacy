/*
 * app/admin/_parts/LogLine.tsx: one History line, kept to one line.
 *
 * Why: Anthony, 2026-12-08 (request 300): "each history takes just 1 line.
 * On desktop, the same thing. So once it's going to go more than 1 line,
 * you cut it with a ... and that ... [is] clickable. Once you click it, it
 * will show the entire sentence for that particular line."
 *
 * How: the line is cut with "..." by the browser when it does not fit.
 * Only a cut line can be tapped; tapping shows the whole line (with the
 * device and upload times for a line saved with no network), and tapping
 * again folds it back.
 *
 * Never: show a patient's name or details. The words name the record only.
 */
'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './admin.module.css'

// ===== 1. The line =====
export default function LogLine({
  time,
  words,
  full,
}: {
  time: string
  // What shows on the one line.
  words: string
  // What shows when it is opened (the same, or more).
  full: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)

  // ===== 2. Is it cut? Checked again when the screen changes size =====
  useEffect(() => {
    const el = box.current
    if (!el || open) return
    const check = () => setCut(el.scrollWidth > el.clientWidth + 1 || full !== words)
    check()
    const watcher = new ResizeObserver(check)
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [open, words, full])

  const tappable = cut || open
  const toggle = () => setOpen(!open)

  // ===== 3. One line, or the whole of it =====
  return (
    <div
      ref={box}
      className={open ? styles.lineOpen : styles.lineOne}
      role={tappable ? 'button' : undefined}
      tabIndex={tappable ? 0 : undefined}
      aria-expanded={tappable ? open : undefined}
      onClick={tappable ? toggle : undefined}
      onKeyDown={
        tappable
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                toggle()
              }
            }
          : undefined
      }
    >
      <b>{time}</b>
      {open ? full : full !== words ? `${words}...` : words}
    </div>
  )
}
