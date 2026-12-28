/*
 * app/admin/_parts/PersonHistory.tsx: one staff member's whole history.
 *
 * Why: Anthony, 2026-11-30: "when you click on each person, it should show
 * you their history... all their activity, easy to read... still minimalist
 * on a phone". Tapping a name in Staff opens this: online or offline, when
 * they were last seen, then everything they did, a day at a time, with when
 * they signed in and out that day.
 *
 * Never: show a customer's name or details. A line names the record,
 * never a person in it.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './admin.module.css'
import LogLine from './LogLine'
import SeenTag from './SeenTag'
import PersonBadge from '@/components/auth/PersonBadge'
import {
  isOnline,
  fullLineWords,
  lineWords,
  loadHistory,
  type LogRow,
  type SessionRow,
  type StaffRow,
} from '@/lib/admin/admin'
import { roleLabel } from '@/lib/auth/roles'
import { HOSPITAL_TIME_ZONE } from '@/lib/time/zone'

const PAGE = 100

// ===== 1. Words for times, in the hospital's own clock =====
const clock = (when: string) =>
  new Date(when).toLocaleTimeString('en-GB', {
    timeZone: HOSPITAL_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  })

// The calendar day as "2026-11-30", so lines can be grouped by day.
const dayKey = (when: string) =>
  new Date(when).toLocaleDateString('en-CA', { timeZone: HOSPITAL_TIME_ZONE })

function dayWords(key: string): string {
  if (key === dayKey(new Date().toISOString())) return 'Today'
  if (key === dayKey(new Date(Date.now() - 24 * 3600 * 1000).toISOString())) return 'Yesterday'
  return new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// "today 14:20", "yesterday 09:05" or "12 Nov, 09:05".
export function seenWords(when: string): string {
  const key = dayKey(when)
  const day = dayWords(key)
  if (day === 'Today') return `today ${clock(when)}`
  if (day === 'Yesterday') return `yesterday ${clock(when)}`
  const short = new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })
  return `${short}, ${clock(when)}`
}

// ===== 2. The card =====
export default function PersonHistory({
  client,
  person,
  stretch,
  editing,
  onEdit,
}: {
  client: SupabaseClient
  person: StaffRow
  // Their latest stretch, from the staff list (it updates by itself).
  stretch: SessionRow | undefined
  editing: boolean
  onEdit: () => void
}) {
  const [count, setCount] = useState(PAGE)
  const [found, setFound] = useState<{
    lines: LogRow[]
    more: boolean
    stretches: SessionRow[]
  } | null>(null)
  const online = isOnline(stretch)

  // Asked again whenever the person or the number of lines changes. The
  // answer is set after it arrives, never straight inside the effect.
  useEffect(() => {
    let current = true
    void loadHistory(client, person.id, count).then((answer) => {
      if (current) setFound(answer)
    })
    return () => {
      current = false
    }
  }, [client, person.id, count])

  // One group per day, newest day first.
  const days: { key: string; lines: LogRow[] }[] = []
  for (const line of found?.lines ?? []) {
    const key = dayKey(line.happened_at)
    const last = days[days.length - 1]
    if (last && last.key === key) last.lines.push(line)
    else days.push({ key, lines: [line] })
  }
  // When they signed in and out on a day.
  const inOut = (key: string) => {
    const that = (found?.stretches ?? []).filter((one) => dayKey(one.started_at) === key)
    if (!that.length) return ''
    const first = that[that.length - 1]
    const last = that[0]
    const out = last.ended_at ?? last.last_seen_at
    return `In ${clock(first.started_at)} · ${isOnline(last) ? 'still in' : `out ${clock(out)}`}`
  }

  return (
    <div className={styles.card}>
      <div className={styles.sectionHead}>
        <PersonBadge name={person.full_name} />
        <div>
          <b>{person.full_name}</b>
          <small>{roleLabel(person.role, person.can_admin)}</small>
        </div>
        <span style={{ marginLeft: 'auto' }}>
          <SeenTag
            online={online}
            seen={stretch ? (stretch.ended_at ?? stretch.last_seen_at) : null}
          />
        </span>
      </div>
      <p className={styles.muted}>
        {online
          ? 'Signed in now.'
          : stretch
            ? `Last seen ${seenWords(stretch.ended_at ?? stretch.last_seen_at)}.`
            : 'Invited, but has never signed in.'}
      </p>
      <div className={styles.buttons}>
        <button className={`${styles.button} ${styles.small}`} onClick={onEdit}>
          {editing ? 'Hide role and access' : 'Change role or access'}
        </button>
      </div>

      <h3 style={{ marginTop: 16 }}>History</h3>
      {!found ? <p className={styles.muted}>Loading…</p> : null}
      {found && !days.length ? <p className={styles.muted}>Nothing recorded yet.</p> : null}
      {days.map((day) => (
        <div key={day.key} style={{ marginTop: 10 }}>
          <b>{dayWords(day.key)}</b>
          <small style={{ display: 'block' }} className={styles.muted}>
            {inOut(day.key)} · {day.lines.length}{' '}
            {day.lines.length === 1 ? 'activity' : 'activities'}
          </small>
          <div className={styles.lines}>
            {day.lines.map((line) => (
              <LogLine
                key={line.id}
                time={clock(line.happened_at)}
                words={lineWords(line)}
                full={fullLineWords(line)}
              />
            ))}
          </div>
        </div>
      ))}
      {found?.more ? (
        <button
          className={`${styles.button} ${styles.small}`}
          onClick={() => setCount(count + PAGE)}
        >
          Show earlier
        </button>
      ) : null}
    </div>
  )
}
