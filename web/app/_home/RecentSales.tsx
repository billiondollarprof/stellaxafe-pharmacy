/*
 * app/_home/RecentSales.tsx: the 3 latest sales on Home, and the way to the
 * whole history.
 *
 * Why: request 388 (Anthony, 2026-12-30): "recently sold medicine, which will
 * only appear like 3 most recent", for a pharmacy with no doctors. Where there
 * are doctors, what they sent takes this place.
 *
 * Never: more than 3. The rest is in Sales history.
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import charts from './charts.module.css'
import styles from './home.module.css'
import { recall, remember } from '@/lib/cache/memory'
import { onChange } from '@/lib/live/changes'
import { loadSales, saleNote, saleTime, saleTitle, type Sale } from '@/lib/sell/history'
import { naira } from '@/lib/sell/prices'
import { HOSPITAL_TIME_ZONE, hospitalDay } from '@/lib/time/zone'

const MOST = 3

// "14:05" today, "Mon 28 Dec" before.
function whenWords(when: string): string {
  if (hospitalDay(when) === hospitalDay(new Date())) return saleTime(when)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: HOSPITAL_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(when))
}

export default function RecentSales({
  client,
  staffId,
  everybody,
}: {
  client: SupabaseClient
  staffId: string
  everybody: boolean
}) {
  const [sales, setSales] = useState<Sale[] | null>(() => recall(staffId, 'home-sales'))
  const load = useCallback(async () => {
    try {
      setSales(remember(staffId, 'home-sales', await loadSales(client, undefined, MOST)))
    } catch {
      // The last ones stay.
    }
  }, [client, staffId])
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0)
    const stop = onChange(client, 'records', () => void load())
    return () => {
      window.clearTimeout(first)
      stop()
    }
  }, [client, load])

  return (
    <section className={styles.card}>
      <div className={charts.recentHead}>
        <h3>Sold recently</h3>
        <Link href="/history/" className={charts.all}>
          See all sales
        </Link>
      </div>
      {sales?.length ? (
        sales.slice(0, MOST).map((sale) => (
          <Link key={sale.id} href={`/history/?sale=${sale.id}`} className={charts.sale}>
            <span>
              <b>{saleTitle(sale)}</b>
              <small>{saleNote(sale, whenWords(sale.created_at), everybody)}</small>
            </span>
            <b>{naira(sale.total)}</b>
          </Link>
        ))
      ) : (
        <p className={styles.muted}>{sales ? 'No sales yet.' : 'Loading…'}</p>
      )}
    </section>
  )
}
