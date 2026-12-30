/*
 * app/stock/in/page.tsx: Receive stock. Find the medicine, tap it, enter the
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
 * A barcode the list knows opens its medicine. A new one is asked about once:
 * the person finds the medicine, and the barcode is kept with it at Confirm
 * (request 305). Medicines sends a new one here as ?code=<barcode>.
 *
 * When that medicine is on no list, Medicines adds it with the barcode, then
 * comes back here with it open (request 386).
 *
 * Never: put anything in the store before Confirm.
 */
'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import FindMedicine, { START_LOOKING, type Picked } from './_parts/FindMedicine'
import NewCode from './_parts/NewCode'
import StockInForm from './_parts/StockInForm'
import styles from '../_parts/stock.module.css'
import AppShell from '@/components/shell/AppShell'
import { noteMove } from '@/lib/nav/back'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { cleanCode } from '@/lib/find/barcode'
import { findByBarcode, loadMedicines, type Medicine } from '@/lib/medicines/medicines'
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
  // A barcode nobody has taught yet.
  const [scanned, setScanned] = useState(() => cleanCode(params.get('code') ?? ''))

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

  const newCode = scanned && lines && !findByBarcode(lines, scanned) ? scanned : null

  // ===== 2. Picking one, leaving it, and saving it =====
  function pick(one: Picked) {
    setMessage(null)
    if (one.fromBigList) setFromBig(one)
    noteMove()
    pickedHere.current = true
    router.push(`/stock/in/?${one.fromBigList ? 'big' : 'medicine'}=${one.id}`)
  }
  function read(code: string) {
    setMessage(null)
    const known = findByBarcode(lines ?? [], code)
    if (known?.is_active) {
      setScanned(null)
      pick({ ...known, fromBigList: false })
    } else if (known) {
      setScanned(null)
      setMessage(`${known.name} ${known.strength ?? ''} is off your list.`)
    } else setScanned(code)
  }
  // Saved: the search is empty and ready for the next one.
  function saved(words: string) {
    setMessage(words)
    setScanned(null)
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
        <h2>Receive stock</h2>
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
            The admin, the pharmacist and the store keeper receive stock.
          </p>
        ) : medicine ? (
          <StockInForm
            key={`${medicine.fromBigList}:${medicine.id}`}
            client={client}
            medicine={medicine}
            barcode={newCode}
            onSaved={saved}
          />
        ) : lines === null ? (
          failed ? null : (
            <p className={styles.muted}>Loading…</p>
          )
        ) : (
          <>
            {newCode ? (
              <NewCode
                code={newCode}
                onAdd={() => {
                  noteMove()
                  router.push(
                    `/medicines/?${looking.kind === 'supply' ? 'tab=supplies&' : ''}add=1&code=${encodeURIComponent(newCode)}`,
                  )
                }}
                onLeave={() => setScanned(null)}
              />
            ) : null}
            <FindMedicine
              client={client}
              lines={lines}
              looking={looking}
              onLook={setLooking}
              onPick={pick}
              onCode={read}
            />
          </>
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
