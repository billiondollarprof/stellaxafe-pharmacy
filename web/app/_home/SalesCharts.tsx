/*
 * app/_home/SalesCharts.tsx: the charts on Home: the sales over time, and what
 * sells most.
 *
 * Why: request 388 (Anthony, 2026-12-30): "do the charts, the insight charts."
 * The look is Rhema's "Patients seen" chart. One choice of period changes both.
 * Touch or point at the chart and it says that day. The arrow keys do the same.
 *
 * Never: show a made up number. A seller sees their own sales only (the
 * database decides).
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import charts from './charts.module.css'
import styles from './home.module.css'
import { recall, remember } from '@/lib/cache/memory'
import { onChange } from '@/lib/live/changes'
import {
  loadInsight,
  PERIODS,
  spread,
  stepWords,
  type Insight,
  type Period,
  type Step,
} from '@/lib/sell/insight'
import { naira } from '@/lib/sell/prices'

const salesWords = (count: number) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? 'sale' : 'sales'}`

export default function SalesCharts({
  client,
  staffId,
  everybody,
}: {
  client: SupabaseClient
  staffId: string
  everybody: boolean
}) {
  const [period, setPeriod] = useState<Period>('week')
  // The last charts shown at once, while fresh ones load.
  const [shown, setShown] = useState<{ period: Period; insight: Insight } | null>(() =>
    recall(staffId, 'insight-week'),
  )

  // ===== 1. The numbers, and again after each sale =====
  const load = useCallback(async () => {
    const insight = await loadInsight(client, period)
    return insight && remember(staffId, `insight-${period}`, { period, insight })
  }, [client, staffId, period])
  useEffect(() => {
    let current = true
    const run = () => void load().then((fresh) => current && fresh && setShown(fresh))
    const first = window.setTimeout(run, 0)
    const stop = onChange(client, 'records', run)
    return () => {
      current = false
      window.clearTimeout(first)
      stop()
    }
  }, [load, client])
  function choose(next: Period) {
    setPeriod(next)
    const kept = recall<{ period: Period; insight: Insight }>(staffId, `insight-${next}`)
    if (kept) setShown(kept)
  }

  // ===== 2. The two cards =====
  const words = PERIODS.find(([key]) => key === (shown?.period ?? period))?.[2] ?? ''
  return (
    <>
      <div className={charts.head}>
        <h3>{everybody ? 'Insights' : 'Your insights'}</h3>
        <div className={charts.segments} role="group" aria-label="Period">
          {PERIODS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={period === key}
              onClick={() => choose(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={charts.pair}>
        <SalesLine
          key={shown?.period}
          title={`${everybody ? 'Sales' : 'Your sales'} ${words}`}
          period={shown?.period ?? period}
          steps={shown?.insight.steps ?? null}
        />
        <BestSellers
          title={`${everybody ? 'Sells most' : 'You sell most'} ${words}`}
          best={shown?.insight.best ?? null}
        />
      </div>
    </>
  )
}

// ===== 3. The sales over time =====
function SalesLine({
  title,
  period,
  steps,
}: {
  title: string
  period: Period
  steps: Step[] | null
}) {
  const [at, setAt] = useState<number | null>(null)
  const all = steps ?? []
  const last = all.length - 1
  const highest = Math.max(1, ...all.map((one) => one.total))
  // Across: percent of the width. Down: percent of the height, with room on top.
  const points = all.map((one, index) => [
    last > 0 ? (index * 100) / last : 50,
    96 - (one.total / highest) * 86,
  ])
  const line = points.map(([x, y], index) => `${index ? 'L' : 'M'}${x} ${y}`).join('')
  const picked = at === null ? null : (all[at] ?? null)
  const sum = all.reduce(
    (so, one) => ({ sales: so.sales + one.sales, total: so.total + one.total }),
    { sales: 0, total: 0 },
  )
  const big = picked ?? sum

  function point(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const part = (event.clientX - box.left) / box.width
    if (last >= 0) setAt(Math.min(last, Math.max(0, Math.round(part * last))))
  }
  function step(event: React.KeyboardEvent) {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!by || last < 0) return
    event.preventDefault()
    setAt(Math.min(last, Math.max(0, (at ?? last + (by < 0 ? 1 : -1)) + by)))
  }

  return (
    <section className={styles.card}>
      <div className={charts.top}>
        <div>
          <h4>{title}</h4>
          <small>
            {picked ? stepWords(picked.day, period, true) : 'Touch the chart for one day'}
          </small>
        </div>
        <div className={charts.big}>
          <b>{steps ? naira(big.total) : '·'}</b>
          <small>{steps ? salesWords(big.sales) : ''}</small>
        </div>
      </div>
      <div
        className={charts.plot}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, last)}
        aria-valuenow={at ?? Math.max(0, last)}
        aria-valuetext={
          picked
            ? `${stepWords(picked.day, period, true)}: ${naira(picked.total)}, ${salesWords(picked.sales)}`
            : `${naira(sum.total)}, ${salesWords(sum.sales)}`
        }
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={() => setAt(null)}
        onKeyDown={step}
        onBlur={() => setAt(null)}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1976d2" stopOpacity="0.35" />
              <stop offset="1" stopColor="#1976d2" stopOpacity="0" />
            </linearGradient>
          </defs>
          {line ? (
            <>
              <path d={`${line}L100 100L0 100Z`} fill="url(#salesFill)" />
              <path
                d={line}
                fill="none"
                stroke="#1976d2"
                strokeWidth="3"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </>
          ) : null}
        </svg>
        {at !== null && points[at] ? (
          <>
            <i className={charts.hair} style={{ left: `${points[at][0]}%` }} />
            <i
              className={charts.dot}
              style={{ left: `${points[at][0]}%`, top: `${points[at][1]}%` }}
            />
          </>
        ) : null}
      </div>
      <div className={charts.axis} aria-hidden="true">
        {spread(all, 7).map((one) => (
          <span key={one.day}>{stepWords(one.day, period)}</span>
        ))}
      </div>
    </section>
  )
}

// ===== 4. What sells most: the 5 biggest, in naira =====
function BestSellers({ title, best }: { title: string; best: Insight['best'] | null }) {
  const highest = Math.max(1, ...(best ?? []).map((one) => one.total))
  return (
    <section className={styles.card}>
      <div className={charts.top}>
        <h4>{title}</h4>
      </div>
      {best?.length ? (
        <ol className={charts.best}>
          {best.map((one) => (
            <li key={`${one.name} ${one.strength}`}>
              <span>
                {one.name} {one.strength}
              </span>
              <b>{naira(one.total)}</b>
              <i style={{ width: `${Math.max(1, (one.total / highest) * 100)}%` }} />
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.muted}>{best ? 'No sales yet.' : 'Loading…'}</p>
      )}
    </section>
  )
}
