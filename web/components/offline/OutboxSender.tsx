/*
 * components/offline/OutboxSender.tsx: sends what waited on this device
 * while the network was down.
 *
 * Why: copied from the Rhema app (its request 128): "when the network is
 * back, the system just automatically push it to server." And: "let them
 * not say that the system is slow, but let them understand that it's the
 * network."
 *
 * When it tries: a few seconds after the app opens, the moment the device
 * says the network is back, and every 30 seconds. Before sending anything
 * again it checks the database does not already have it, so a reply lost
 * on the way never makes a double.
 *
 * What shows: a small pill, "2 entries are waiting for the network", only
 * while something waits. Tap it to see what. Anything the database refused
 * (not a network problem) says so, with Discard.
 *
 * After an entry arrives, the server is told when it was first saved on
 * the device (mark_offline_save), so the activity log shows both times.
 * Until that is told the task stays as a small note, not shown as waiting.
 *
 * Never: send something twice, or hide that something has not been sent.
 */
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './offline.module.css'
import {
  OUTBOX_CHANGED,
  isNetworkFailure,
  markFailed,
  markSent,
  readOutbox,
  removeFromOutbox,
  type OutboxTask,
} from '@/lib/offline/outbox'

// ===== 1. Is it already saved? (a reply that got lost on the way) =====
// Every plain value must match, saved at or after the task was made.
// Answers the saved row's id, or null when it is not there yet.
async function findSaved(client: SupabaseClient, task: OutboxTask): Promise<string | null> {
  const since = new Date(task.created - 60_000).toISOString()
  const plain = Object.fromEntries(
    Object.entries(task.values).filter(([, value]) => value !== null && typeof value !== 'object'),
  ) as Record<string, string | number | boolean>
  const { data } = await client
    .from(task.table)
    .select('id')
    .match(plain)
    .gte('created_at', since)
    .limit(1)
  return data && data.length ? String(data[0].id) : null
}

// ===== 2. Tell the server when it was saved on this device =====
// Answers false when the network is still down, so it is tried again.
async function tellSavedTime(client: SupabaseClient, staffId: string, task: OutboxTask) {
  if (!task.sent) return true
  const savedAt = new Date(task.savedAt ?? task.created).toISOString()
  const { error } = await client.rpc('mark_offline_save', {
    tbl: task.sent.table,
    rid: task.sent.rid,
    saved_at: savedAt,
  })
  if (isNetworkFailure(error)) return false
  // Told, or refused (nothing to mark): either way nothing is left to do.
  removeFromOutbox(staffId, task.id)
  return true
}

// The entry is in, as this row: keep a note, then tell its saved time.
async function arrived(
  client: SupabaseClient,
  staffId: string,
  task: OutboxTask,
  rid: string | null,
) {
  if (!rid) {
    removeFromOutbox(staffId, task.id)
    return true
  }
  const sent = { table: task.table, rid }
  markSent(staffId, task.id, sent)
  return tellSavedTime(client, staffId, { ...task, sent })
}

// ===== 3. Send one; answers false when the network is still down =====
async function sendOne(client: SupabaseClient, staffId: string, task: OutboxTask) {
  // Already in: only its saved time is left to tell.
  if (task.sent) return tellSavedTime(client, staffId, task)
  try {
    const found = await findSaved(client, task)
    if (found) return arrived(client, staffId, task, found)
  } catch {
    return false
  }
  const { error } = await client.from(task.table).insert(task.values)
  if (isNetworkFailure(error)) return false
  if (!error) {
    // Find the new row, so its saved time can be told. If the look up
    // fails, the entry is in all the same: only the time is not told.
    let rid: string | null = null
    try {
      rid = await findSaved(client, task)
    } catch {
      rid = null
    }
    return arrived(client, staffId, task, rid)
  }
  // The double tap guard: the first one is in already.
  if (error.code === '23505') {
    removeFromOutbox(staffId, task.id)
    return true
  }
  markFailed(staffId, task.id, 'Could not be saved. Open it and add it again.')
  return true
}

export default function OutboxSender({
  client,
  staffId,
}: {
  client: SupabaseClient
  staffId: string
}) {
  const [tasks, setTasks] = useState<OutboxTask[]>([])
  const [open, setOpen] = useState(false)
  const sending = useRef(false)

  // ===== 4. Send everything waiting, in order, stopping if the network drops =====
  const sendAll = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    for (const task of readOutbox(staffId)) {
      if (task.failed) continue
      if (!(await sendOne(client, staffId, task))) break
    }
    sending.current = false
  }, [client, staffId])

  useEffect(() => {
    // A task that only has its saved time left to tell is not waiting.
    const show = () => setTasks(readOutbox(staffId).filter((task) => !task.sent))
    const first = window.setTimeout(() => {
      show()
      void sendAll()
    }, 3000)
    const timer = window.setInterval(() => void sendAll(), 30_000)
    const online = () => void sendAll()
    window.addEventListener(OUTBOX_CHANGED, show)
    window.addEventListener('online', online)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      window.removeEventListener(OUTBOX_CHANGED, show)
      window.removeEventListener('online', online)
    }
  }, [staffId, sendAll])

  if (tasks.length === 0) return null
  const failed = tasks.filter((task) => task.failed).length

  // ===== 5. The pill, and what is waiting =====
  return (
    <div className={styles.wrap}>
      {open ? (
        <div className={styles.panel}>
          <b>Waiting to send</b>
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>
                <span>
                  {task.label}
                  <small>{task.failed ?? 'Sends when the network is back'}</small>
                </span>
                {task.failed ? (
                  <button onClick={() => removeFromOutbox(staffId, task.id)}>Discard</button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <button
        className={`${styles.pill} ${failed ? styles.pillFailed : ''}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {failed
          ? `${failed === 1 ? '1 entry' : `${failed} entries`} could not be sent`
          : `${tasks.length === 1 ? '1 entry is' : `${tasks.length} entries are`} waiting for the network`}
      </button>
    </div>
  )
}
