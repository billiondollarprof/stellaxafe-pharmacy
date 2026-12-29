/*
 * app/stock/count/page.tsx: Count or correct, for one medicine
 * (/stock/count/?medicine=2).
 *
 * Why: Anthony, 2026-12-29 (request 374): the shelf is counted against what
 * the app says, and a wrong number is put right.
 *
 * Never: change a number without the window that shows the difference.
 */
'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import CountForm from './_parts/CountForm'
import styles from '../_parts/stock.module.css'
import AppShell from '@/components/shell/AppShell'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { loadChanges, loadReasons, type PastChange } from '@/lib/stock/count-shelf'
import { canStockIn, loadStock, type InStore } from '@/lib/stock/stock'

type Read = { store: InStore | null; past: PastChange[]; reasons: string[] }

function Count() {
  const auth = useAuth()
  useRightPage(auth.status, '/stock/count/')
  const { client, staff } = auth
  const router = useRouter()
  const id = Number(useSearchParams().get('medicine')) || null

  const [read, setRead] = useState<Read | null>(null)
  const [failed, setFailed] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // Goes up after each save, so the numbers are read again.
  const [round, setRound] = useState(0)
  const allowed = canStockIn(staff?.role, staff?.can_admin)

  // ===== 1. The numbers, the last changes and the reasons =====
  useEffect(() => {
    if (auth.status !== 'ready' || !client || !id || !allowed) return
    let current = true
    Promise.all([loadStock(client, id), loadChanges(client, id), loadReasons(client)])
      .then(([[store], past, reasons]) => {
        if (!current) return
        setRead({ store: store ?? null, past, reasons })
        setFailed(false)
      })
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [auth.status, client, id, allowed, round])

  if (auth.status !== 'ready' || !client || !staff) return null

  // ===== 2. The page =====
  return (
    <AppShell>
      <div className={styles.page}>
        <h2>Count or correct</h2>
        {message ? (
          <p className={styles.good} role="status">
            {message}
          </p>
        ) : null}
        {!allowed ? (
          <p className={styles.muted}>
            The admin, the pharmacist and the store keeper count the shelf.
          </p>
        ) : failed ? (
          <p className={styles.error}>The store could not be read. Check the internet.</p>
        ) : id && !read ? (
          <p className={styles.muted}>Loading…</p>
        ) : read?.store ? (
          <CountForm
            key={round}
            client={client}
            store={read.store}
            past={read.past}
            reasons={read.reasons}
            onSaved={(words) => {
              setMessage(words)
              setRead(null)
              setRound(round + 1)
              window.scrollTo({ top: 0 })
            }}
          />
        ) : (
          <>
            <p className={styles.muted}>None of it is in the store. Pick one from Stock.</p>
            <button
              type="button"
              className={`${styles.button} ${styles.wide}`}
              onClick={() => router.push('/stock/')}
            >
              Open Stock
            </button>
          </>
        )}
      </div>
    </AppShell>
  )
}

// The address is read in the browser, so the page waits for it.
export default function CountPage() {
  return (
    <Suspense fallback={null}>
      <Count />
    </Suspense>
  )
}
