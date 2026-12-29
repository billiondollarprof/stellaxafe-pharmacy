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
 * The medicine picked is in the address: ?medicine=<number> for one on the
 * pharmacy's own list (Medicines opens this too), ?big=<number> for one from
 * the big list. So Back goes to the list, one step (request 380).
 *
 * Never: put anything in the store before Confirm.
 */
'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import FindMedicine, { START_LOOKING, type Picked } from './_parts/FindMedicine'
import StockInForm from './_parts/StockInForm'
import styles from '../_parts/stock.module.css'
import AppShell from '@/components/shell/AppShell'
import { hasMoved, noteMove, oneStepUp } from '@/lib/nav/back'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { loadMedicines, type Medicine } from '@/lib/medicines/medicines'
import { canStockIn } from '@/lib/stock/stock'

function StockIn() {
  const auth = useAuth()
  useRightPage(auth.status, '/stock/in/')
  const { client, staff } = auth
  const router = useRouter()
  const params = useSearchParams()
  const asked = Number(params.get('medicine')) || null
  const askedBig = Number(params.get('big')) || null

  const [lines, setLines] = useState<Medicine[] | null>(null)
  const [failed, setFailed] = useState(false)
  // The last one picked from the big list, which this page does not hold.
  const [fromBig, setFromBig] = useState<Picked | null>(null)
  const [looking, setLooking] = useState(START_LOOKING)
  // Picked from the list here, not sent by Medicines.
  const pickedHere = useRef(false)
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
  const own = asked ? lines?.find((line) => line.id === asked) : undefined
  const medicine: Picked | null = own
    ? { ...own, fromBigList: false }
    : askedBig && fromBig?.id === askedBig
      ? fromBig
      : null

  // ===== 2. Picking one, leaving it, and saving it =====
  function pick(one: Picked) {
    setMessage(null)
    if (one.fromBigList) setFromBig(one)
    noteMove()
    pickedHere.current = true
    router.push(`/stock/in/?${one.fromBigList ? 'big' : 'medicine'}=${one.id}`)
  }
  // The same as the Back button: to the list, or to Medicines.
  function leave() {
    if (hasMoved()) router.back()
    else router.replace(oneStepUp('/stock/in/', window.location.search))
  }
  // Saved: the search is empty and ready for the next one.
  function saved(words: string) {
    setMessage(words)
    setLooking({ ...START_LOOKING, kind: looking.kind })
    // Back to the list it was picked from, so Back is never pressed twice.
    if (pickedHere.current) router.back()
    else router.replace('/stock/in/')
    pickedHere.current = false
    void load()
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
            onSaved={saved}
            onCancel={leave}
          />
        ) : lines === null ? (
          failed ? null : (
            <p className={styles.muted}>Loading…</p>
          )
        ) : (
          <FindMedicine
            client={client}
            lines={lines}
            looking={looking}
            onLook={setLooking}
            onPick={pick}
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
