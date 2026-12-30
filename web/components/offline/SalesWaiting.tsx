/*
 * components/offline/SalesWaiting.tsx: "2 sales waiting to send", and which.
 *
 * Why: request 389. The seller must know a sale made with no internet is safe
 * on the device, and goes by itself.
 *
 * Never: offer to throw one away. The money for it was taken.
 */
'use client'

import { useMemo, useState } from 'react'
import styles from './offline.module.css'
import { naira } from '@/lib/sell/prices'
import { whenWords } from '@/lib/sell/receipt'
import { useWaitingWords, waitingFrom } from '@/lib/sell/waiting'

export default function SalesWaiting({ staffId }: { staffId: string }) {
  const words = useWaitingWords(staffId)
  const sales = useMemo(() => waitingFrom(words).filter((one) => one.holdUntil === 0), [words])
  const [open, setOpen] = useState(false)
  if (sales.length === 0) return null
  const refused = sales.filter((one) => one.refused).length
  const many = (count: number) => (count === 1 ? '1 sale' : `${count} sales`)
  return (
    <div className={styles.wrap}>
      {open ? (
        <div className={`${styles.panel} ${styles.sales}`}>
          <b>{refused ? 'Kept on this device' : 'Safe on this device'}</b>
          <ul>
            {sales.map((sale) => (
              <li key={sale.saleKey}>
                <span>
                  {naira(sale.receipt.total)}
                  <small>{whenWords(sale.receipt.when)}</small>
                  <small>
                    {sale.refused
                      ? `Not accepted: ${sale.refused}. Show the store owner.`
                      : 'Sends by itself when the internet is back'}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <button
        type="button"
        className={`${styles.pill} ${refused ? styles.pillFailed : ''}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {refused ? `${many(refused)} not accepted` : `${many(sales.length)} waiting to send`}
      </button>
    </div>
  )
}
