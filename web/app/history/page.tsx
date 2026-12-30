/*
 * app/history/page.tsx: Sales history. Every sale, the newest first, under its
 * day. A tap opens its receipt again.
 *
 * Why: request 374: the sale stays in the history. A seller sees their own;
 * the admin and the pharmacist see everybody's (the database decides).
 *
 * Never: change a sale. Returns will be their own step.
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import styles from './history.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import Receipt from '@/components/receipt/Receipt'
import AppShell from '@/components/shell/AppShell'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { onChange } from '@/lib/live/changes'
import { canManage } from '@/lib/medicines/medicines'
import { loadSales, PAGE, type Sale } from '@/lib/sell/history'
import { naira } from '@/lib/sell/prices'
import { soldWords } from '@/lib/sell/receipt'
import { PAID_WORDS } from '@/lib/sell/sell'
import { HOSPITAL_TIME_ZONE, hospitalDay } from '@/lib/time/zone'

const timeWords = (when: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: HOSPITAL_TIME_ZONE, timeStyle: 'short' }).format(
    new Date(when),
  )
function dayWords(day: string): string {
  if (day === hospitalDay(new Date())) return 'Today'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'full' }).format(
    new Date(`${day}T00:00:00Z`),
  )
}

export default function HistoryPage() {
  const auth = useAuth()
  useRightPage(auth.status, '/history/')
  const { client, staff } = auth
  const [sales, setSales] = useState<Sale[] | null>(null)
  const [more, setMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<Sale | null>(null)

  // ===== 1. The newest, again after each change; older ones when asked =====
  const load = useCallback(async () => {
    if (!client) return
    try {
      const fresh = await loadSales(client)
      setSales(fresh)
      setMore(fresh.length === PAGE)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [client])
  useEffect(() => {
    if (auth.status !== 'ready' || !client) return
    const timer = window.setTimeout(load, 0)
    const stop = onChange(client, 'records', () => void load())
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [auth.status, load, client])
  async function older() {
    if (!client || !sales?.length) return
    try {
      const next = await loadSales(client, sales[sales.length - 1].number)
      setSales([...sales, ...next])
      setMore(next.length === PAGE)
    } catch {
      setFailed(true)
    }
  }

  if (auth.status !== 'ready' || !client || !staff) return null
  const everybody = canManage(staff.role, staff.can_admin)
  const days = [...new Set((sales ?? []).map((sale) => hospitalDay(sale.created_at)))]

  // ===== 2. The page =====
  return (
    <AppShell>
      <div className={styles.page}>
        <h2>Sales history</h2>
        {everybody ? null : <p className={styles.muted}>The sales you made.</p>}
        {failed ? (
          <p className={styles.error}>The sales could not be read. Check the internet.</p>
        ) : null}
        {!sales && !failed ? <p className={styles.muted}>Loading…</p> : null}
        {sales?.length === 0 ? <p className={styles.muted}>No sales yet.</p> : null}
        {days.map((day) => (
          <section key={day}>
            <h3>{dayWords(day)}</h3>
            {(sales ?? [])
              .filter((sale) => hospitalDay(sale.created_at) === day)
              .map((sale) => (
                <button
                  key={sale.id}
                  type="button"
                  className={styles.sale}
                  onClick={() => setOpen(sale)}
                >
                  <span className={styles.what}>
                    <b>
                      {sale.lines[0]?.medicine?.name ?? 'A medicine'}
                      {sale.lines.length > 1 ? ` and ${sale.lines.length - 1} more` : ''}
                    </b>
                    <small>
                      {[
                        timeWords(sale.created_at),
                        `Receipt ${sale.number}`,
                        PAID_WORDS[sale.paid_by],
                        everybody && sale.seller?.full_name,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <b>{naira(sale.total)}</b>
                </button>
              ))}
          </section>
        ))}
        {more ? (
          <button type="button" className={styles.older} onClick={() => void older()}>
            See older sales
          </button>
        ) : null}
        {open ? (
          <FloatingWindow title="Receipt" onClose={() => setOpen(null)}>
            <Receipt
              receipt={{
                place: staff.place?.name ?? 'Pharmacy',
                number: open.number,
                when: open.created_at,
                seller: open.seller?.full_name ?? 'Staff',
                paidBy: open.paid_by,
                total: open.total,
                lines: open.lines.map((line) => ({
                  key: line.id,
                  name: line.medicine
                    ? `${line.medicine.name} ${line.medicine.strength ?? ''}`.trim()
                    : 'A medicine',
                  what: soldWords(
                    { way: line.sold_as, count: line.count, price: line.price },
                    line.medicine ?? { unit: 'piece' },
                  ),
                  amount: line.amount,
                })),
              }}
            />
            <div className={windowStyles.buttons}>
              <button
                type="button"
                className={`${windowStyles.button} ${windowStyles.primary}`}
                onClick={() => setOpen(null)}
              >
                Close
              </button>
            </div>
          </FloatingWindow>
        ) : null}
      </div>
    </AppShell>
  )
}
