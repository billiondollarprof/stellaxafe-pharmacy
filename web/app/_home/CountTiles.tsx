/*
 * app/_home/CountTiles.tsx: the count tiles on Home, as in the Rhema app.
 *
 * Why: at a glance, how the medicine list stands. Real counts from the
 * database. Today's sales, low stock and what expires soon take their place
 * when selling and stock are built (docs/PLAN.md, part 4).
 *
 * Never: show a made up number. A count that is not known yet is a dot.
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './home.module.css'
import { recall, remember } from '@/lib/cache/memory'
import { onChange } from '@/lib/live/changes'
import { countMedicines, type MedicineCounts } from '@/lib/medicines/counts'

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
  const [counts, setCounts] = useState<MedicineCounts | null>(() => recall(staffId, 'home-counts'))

  const refresh = useCallback(async () => {
    const fresh = await countMedicines(client)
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
  const tiles: [string, number | undefined, string][] = [
    ['Medicines', counts?.medicines, '#00897b'],
    ['Supplies', counts?.supplies, '#1976d2'],
    ...(manager
      ? ([
          ['Waiting for your confirm', counts?.waiting, '#ef6c00'],
          ['Not checked yet', counts?.unchecked, '#7e57c2'],
        ] as [string, number | undefined, string][])
      : []),
  ]
  return (
    <div className={styles.tiles}>
      {tiles.map(([label, value, colour]) => (
        <div
          key={label}
          className={`${styles.card} ${styles.tile}`}
          style={{ '--c': colour, borderTopColor: colour } as React.CSSProperties}
        >
          <b>{value === undefined ? '·' : value.toLocaleString('en-GB')}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}
