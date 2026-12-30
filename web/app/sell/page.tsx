/*
 * app/sell/page.tsx: Sell. Find the medicine, pick how much and which expiry
 * date, take the money, give the receipt.
 *
 * Why: requests 374 and 384 (Anthony, 2026-12-29), docs/PLAN.md step 3.
 *
 * Never: show it to somebody who may not sell. The database refuses them too.
 */
'use client'

import { Suspense } from 'react'
import styles from './_parts/sell.module.css'
import ScreenButton from './_parts/ScreenButton'
import SellDesk from './_parts/SellDesk'
import AppShell from '@/components/shell/AppShell'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { rightsOf } from '@/lib/auth/rights'

function Sell() {
  const auth = useAuth()
  useRightPage(auth.status, '/sell/')
  const { client, staff } = auth
  if (auth.status !== 'ready' || !client || !staff) return null
  return (
    <AppShell>
      <div className={styles.page}>
        <div className={styles.titleRow}>
          <h2>Sell</h2>
          {rightsOf(staff).sell ? <ScreenButton client={client} placeId={staff.place_id} /> : null}
        </div>
        {rightsOf(staff).sell ? (
          <SellDesk key={staff.id} client={client} staff={staff} />
        ) : (
          <p className={styles.muted}>The store owner, the pharmacist and sales sell.</p>
        )}
      </div>
    </AppShell>
  )
}

// The address is read in the browser, so the page waits for it.
export default function SellPage() {
  return (
    <Suspense fallback={null}>
      <Sell />
    </Suspense>
  )
}
