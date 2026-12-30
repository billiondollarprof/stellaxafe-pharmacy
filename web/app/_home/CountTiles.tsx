/*
 * app/_home/CountTiles.tsx: the count tiles on Home, as in the Rhema app, and
 * the alert when something is close to expiry or already expired.
 *
 * Why: Anthony, 2026-12-29 (request 374): "when the medicine is about
 * expiring, the system usually alerts that the expiry date is close." Real
 * counts from the database. The sales have their own chart (SalesCharts.tsx).
 *
 * Never: show a made up number. A count that is not known yet is a dot.
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './home.module.css'
import { recall, remember } from '@/lib/cache/memory'
import { onChange } from '@/lib/live/changes'
import { countHome, type HomeCounts } from '@/lib/medicines/counts'

export default function CountTiles({
  client,
  staffId,
  manager,
}: {
  client: SupabaseClient
  staffId: string
  manager: boolean
}) {
  // The last numbers shown at once, while fresh ones load.
  const [counts, setCounts] = useState<HomeCounts | null>(() => recall(staffId, 'home-counts'))

  const refresh = useCallback(async () => {
    const fresh = await countHome(client)
    if (fresh) setCounts(remember(staffId, 'home-counts', fresh))
  }, [client, staffId])

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0)
    const stop = onChange(client, 'records', () => void refresh())
    return () => {
      window.clearTimeout(first)
      stop()
    }
  }, [client, refresh])

  // Confirming is the admin's and the pharmacist's job, so only they see it.
  const tiles: [string, number | undefined, string, string][] = [
    ['In the store', counts?.inStore, '#00897b', '/stock/'],
    ['Close to expiry', counts?.close, '#ef6c00', '/stock/?tab=expiry'],
    ['Expired', counts?.expired, '#d32f2f', '/stock/?tab=expiry'],
    manager
      ? ['Waiting for your confirm', counts?.waiting, '#7e57c2', '/medicines/']
      : ['Medicines on the list', counts?.listed, '#1976d2', '/medicines/'],
  ]
  // "2 medicines have expired. 3 are close to expiry."
  const alerts: string[] = []
  if (counts?.expired)
    alerts.push(
      `${counts.expired} expired. Take ${counts.expired === 1 ? 'it' : 'them'} off the shelf.`,
    )
  if (counts?.close) alerts.push(`${counts.close} close to expiry.`)

  return (
    <>
      {counts?.short ? (
        <Link href="/stock/" className={styles.banner} role="status">
          <b>
            {counts.short === 1
              ? '1 medicine is short. Count it.'
              : `${counts.short} medicines are short. Count them.`}
          </b>
        </Link>
      ) : null}
      {alerts.length > 0 ? (
        <Link href="/stock/?tab=expiry" className={styles.banner} role="status">
          <b>{alerts.join(' ')}</b>
        </Link>
      ) : null}
      <div className={styles.tiles}>
        {tiles.map(([label, value, colour, href]) => (
          <Link
            key={label}
            href={href}
            className={`${styles.card} ${styles.tile}`}
            style={{ '--c': colour, borderTopColor: colour } as React.CSSProperties}
          >
            <b>{value === undefined ? '·' : value.toLocaleString('en-GB')}</b>
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </>
  )
}
