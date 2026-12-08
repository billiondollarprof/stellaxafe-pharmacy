/*
 * components/confirm/FloatingWindow.tsx: the floating window that asks "are you
 * sure?", or asks for the PIN, before something that matters.
 *
 * Why: Anthony, 2026-12-02: "when somebody is doing something, just make it a
 * floated window... it will act like a blocker with some text as to why we are
 * doing what we are doing... then it asks you to enter your PIN to confirm... Not
 * a drop down. Don't use that pattern in the system." So every confirmation and
 * every PIN asked for, from Write off the debt to Admit, Disconnect and Cancel
 * bill, is this window: it floats in the middle, blocks the screen behind it,
 * says in plain words what is about to happen, then asks.
 *
 * How: put the buttons inside it, as children, using the classes from
 * FloatingWindow.module.css (buttons, button, primary, danger). Escape and a tap
 * on the dark part behind close it, as Cancel does.
 *
 * Never: act on a tap outside, or open a confirmation in the page itself.
 */
'use client'

import { useEffect } from 'react'
import styles from './FloatingWindow.module.css'

export default function FloatingWindow({
  title,
  why,
  onClose,
  children,
}: {
  title: string
  // One or two plain lines on what is about to happen and why.
  why?: string
  // Closing it does nothing else: the same as Cancel.
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onClose])

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.window}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h3>{title}</h3>
        {why ? <p className={styles.why}>{why}</p> : null}
        {children}
      </div>
    </div>
  )
}
