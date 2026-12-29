/*
 * app/stock/in/page.tsx: Stock in. Find the medicine, tap it, enter the
 * expiry date and how many came in, check it, confirm.
 *
 * Why: Anthony, 2026-12-29 (request 374): "they search for the medicine, and
 * once they enter the expiry date, it means they have it... the confirmation
 * part will just come after they've entered everything. They just confirm and
 * the system just takes it in." A delivery is 50 to 100 items, so after each
 * one the search is ready for the next.
 *
 * Medicines opens this with ?medicine=<number> for one line.
 *
 * Never: put anything in the store before Confirm.
 */
'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import FindMedicine, { type Picked } from './_parts/FindMedicine'
import StockInForm from './_parts/StockInForm'
import styles from '../_parts/stock.module.css'
import AppShell from '@/components/shell/AppShell'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { loadMedicines, type Medicine } from '@/lib/medicines/medicines'
import { canStockIn } from '@/lib/stock/stock'

function StockIn() {
  const auth = useAuth()
  useRightPage(auth.status, '/stock/in/')
  const { client, staff } = auth
  const router = useRouter()
  const asked = Number(useSearchParams().get('medicine')) || null

  const [lines, setLines] = useState<Medicine[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // ===== 1. The pharmacy's own list, once =====
  const load = useCallback(async () => {
    if (!client) return
    try {
      setLines(await loadMedicines(client))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [client])
  useEffect(() => {
    if (auth.status !== 'ready') return
    const timer = window.setTimeout(load, 0)
    return () => window.clearTimeout(timer)
  }, [auth.status, load])

  if (auth.status !== 'ready' || !client || !staff) return null
  const allowed = canStockIn(staff.role, staff.can_admin)
  // The one Medicines sent, until it is saved or cancelled.
  const sent = asked ? lines?.find((line) => line.id === asked) : undefined
  const medicine: Picked | null = picked ?? (sent ? { ...sent, fromBigList: false } : null)

  // ===== 2. Back to the search, ready for the next one =====
  function next(words: string | null) {
    setPicked(null)
    setMessage(words)
    if (asked) router.replace('/stock/in/')
    if (words) void load()
    window.scrollTo({ top: 0 })
  }

  // ===== 3. The page =====
  return (
    <AppShell>
      <div className={styles.page}>
        <h2>Stock in</h2>
        {message ? (
          <p className={styles.good} role="status">
            {message}
          </p>
        ) : null}
        {failed ? (
          <p className={styles.error}>The list could not be read. Check the internet.</p>
        ) : null}
        {!allowed ? (
          <p className={styles.muted}>
            The admin, the pharmacist and the store keeper put stock in.
          </p>
        ) : medicine ? (
          <StockInForm
            key={`${medicine.fromBigList}:${medicine.id}`}
            client={client}
            medicine={medicine}
            onSaved={next}
            onCancel={() => next(null)}
          />
        ) : lines === null ? (
          failed ? null : (
            <p className={styles.muted}>Loading…</p>
          )
        ) : (
          <FindMedicine
            client={client}
            lines={lines}
            onPick={(one) => {
              setMessage(null)
              setPicked(one)
              window.scrollTo({ top: 0 })
            }}
          />
        )}
      </div>
    </AppShell>
  )
}

// The address is read in the browser, so the page waits for it.
export default function StockInPage() {
  return (
    <Suspense fallback={null}>
      <StockIn />
    </Suspense>
  )
}
