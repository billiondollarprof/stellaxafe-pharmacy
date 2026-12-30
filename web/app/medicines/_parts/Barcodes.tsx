/*
 * app/medicines/_parts/Barcodes.tsx: the barcodes this medicine is found by,
 * and taking one off when it was put on the wrong medicine.
 *
 * Why: request 386 (2026-12-30). One medicine can have several barcodes: one
 * for each company and each pack size. A wrong one would open the wrong
 * medicine at every sale, so there has to be a way to undo it.
 *
 * Never: take one off without asking first.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './medicines.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { forgetBarcode, type Medicine } from '@/lib/medicines/medicines'

export default function Barcodes({ client, line }: { client: SupabaseClient; line: Medicine }) {
  const [asking, setAsking] = useState<string | null>(null)
  // Taken off while this is open; the list itself comes back fresh after.
  const [gone, setGone] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const codes = line.barcodes.map((one) => one.code).filter((code) => !gone.includes(code))
  const title = `${line.name} ${line.strength ?? ''}`.trim()

  async function takeOff(code: string) {
    setBusy(true)
    setProblem(null)
    const failed = await forgetBarcode(client, line.id, code)
    setBusy(false)
    if (failed) {
      setProblem(failed)
      return
    }
    setGone([...gone, code])
    setAsking(null)
  }

  if (codes.length === 0) return null
  return (
    <div className={styles.field} role="group" aria-label="Barcodes">
      <span className={styles.pickLabel}>Barcodes</span>
      {codes.map((code) => (
        <div key={code} className={styles.line}>
          <span className={styles.lineText}>{code}</span>
          <button
            type="button"
            className={`${styles.button} ${styles.small}`}
            aria-label={`Take barcode ${code} off`}
            onClick={() => {
              setProblem(null)
              setAsking(code)
            }}
          >
            Take off
          </button>
        </div>
      ))}
      {asking ? (
        <FloatingWindow
          title="Take this barcode off?"
          why={`Scanning ${asking} will no longer open ${title}. You can then put it on the right medicine.`}
          onClose={() => (busy ? undefined : setAsking(null))}
        >
          {problem ? <p className={windowStyles.problem}>{problem}</p> : null}
          <div className={windowStyles.buttons}>
            <button
              type="button"
              className={windowStyles.button}
              disabled={busy}
              onClick={() => setAsking(null)}
            >
              Go back
            </button>
            <button
              type="button"
              className={`${windowStyles.button} ${windowStyles.danger}`}
              disabled={busy}
              onClick={() => void takeOff(asking)}
            >
              {busy ? 'Saving…' : 'Take it off'}
            </button>
          </div>
        </FloatingWindow>
      ) : null}
    </div>
  )
}
