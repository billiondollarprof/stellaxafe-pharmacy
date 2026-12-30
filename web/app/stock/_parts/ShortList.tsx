/*
 * app/stock/_parts/ShortList.tsx: what is short, at the top of Stock, with the
 * way to count it and to say it was checked.
 *
 * Why: request 389 (Anthony, 2026-12-30): two computers with no internet can
 * sell the same last pack. "It should show that this thing is short, and they
 * should check for it."
 *
 * Never: change a number here. Counting the shelf does (stock/count).
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './stock.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { onChange } from '@/lib/live/changes'
import { loadShort, shortChecked, type Short } from '@/lib/stock/short'
import { countWords, expiryWords } from '@/lib/stock/stock'

const nameOf = (one: Short) => `${one.medicine.name} ${one.medicine.strength ?? ''}`.trim()

export default function ShortList({ client }: { client: SupabaseClient }) {
  const router = useRouter()
  const [all, setAll] = useState<Short[]>([])
  const [asking, setAsking] = useState<Short | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const load = useCallback(async () => {
    const fresh = await loadShort(client)
    if (fresh) setAll(fresh)
  }, [client])
  useEffect(() => {
    const timer = window.setTimeout(load, 0)
    const stop = onChange(client, 'records', () => void load())
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [client, load])

  async function checked(one: Short) {
    setBusy(true)
    setProblem(await shortChecked(client, one.medicine.id))
    setBusy(false)
    setAll((await loadShort(client)) ?? all)
  }

  if (all.length === 0) return null
  // Still in the list after "checked": it was not saved.
  const open = asking && all.find((one) => one.medicine.id === asking.medicine.id)
  return (
    <section className={styles.short} aria-label="Short">
      <b>Short: count {all.length === 1 ? 'it' : 'them'}</b>
      <p>More was sold with no internet than the store had.</p>
      <ul>
        {all.map((one) => (
          <li key={one.medicine.id}>
            <span className={styles.name}>
              <b>{nameOf(one)}</b>
              {one.dates.map((each) => (
                <small key={each.expires_on ?? 'none'}>
                  {countWords(each.units, one.medicine)} short · {expiryWords(each.expires_on)}
                </small>
              ))}
            </span>
            <span className={styles.pair}>
              <button
                type="button"
                className={styles.button}
                onClick={() => router.push(`/stock/count/?medicine=${one.medicine.id}`)}
              >
                Count it
              </button>
              <button
                type="button"
                className={styles.button}
                onClick={() => {
                  setProblem(null)
                  setAsking(one)
                }}
              >
                Checked
              </button>
            </span>
          </li>
        ))}
      </ul>
      {open ? (
        <FloatingWindow
          title={`Is ${nameOf(open)} checked?`}
          why="It leaves this list. Your name and the time are kept."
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
              className={`${windowStyles.button} ${windowStyles.primary}`}
              disabled={busy}
              onClick={() => void checked(open)}
            >
              {busy ? 'Saving…' : 'Yes, checked'}
            </button>
          </div>
        </FloatingWindow>
      ) : null}
    </section>
  )
}
