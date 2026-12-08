/*
 * lib/offline/outbox.ts: things saved on this device while the network was
 * down, waiting to be sent.
 *
 * Why: copied from the Rhema app (its request 128). A pharmacy's network
 * drops too, and a sale or a delivery must not be lost because of it:
 * "when the network is back, the system just automatically push it to
 * server."
 *
 * What waits here, as plain text only (never a file or a picture): one
 * row for one table. The sender (components/offline/OutboxSender) sends
 * them when it can. The database's double tap guard and a check before
 * each resend make sure nothing is saved twice.
 *
 * Kept per person on this device. It is NOT wiped at sign out: it is sent
 * when that person signs in here again.
 *
 * After an entry reaches the server, it stays here only as a small note
 * (sent) until the server has also been told when it was first saved on
 * this device, so the activity log can show both times.
 *
 * Never: keep anything here after it is sent and its time is told.
 */

import { serverNow } from '../time/serverTime'

// ===== 1. Shapes =====
export type OutboxTask = {
  id: string
  kind: 'row'
  created: number
  // What the person reads in the waiting list, e.g. "Sale of 2 items".
  label: string
  table: string
  values: Record<string, unknown>
  failed?: string
  // When it was saved here, on the corrected clock.
  savedAt?: number
  // Reached the server; only the saved time is still to be told.
  sent?: { table: string; rid: string }
}

export const OUTBOX_CHANGED = 'pharmacy-outbox-changed'

function key(staffId: string) {
  return `pharmacy-outbox-${staffId}`
}

// ===== 2. Read and write, never crashing in a private window =====
export function readOutbox(staffId: string): OutboxTask[] {
  try {
    return JSON.parse(localStorage.getItem(key(staffId)) ?? '[]') as OutboxTask[]
  } catch {
    return []
  }
}

function writeOutbox(staffId: string, tasks: OutboxTask[]) {
  try {
    if (tasks.length) localStorage.setItem(key(staffId), JSON.stringify(tasks))
    else localStorage.removeItem(key(staffId))
  } catch {
    // Storage full or blocked: the task stays only in this page's memory.
  }
  window.dispatchEvent(new Event(OUTBOX_CHANGED))
}

// A task as callers write it, before an id and a time are added.
type NewTask = { kind: 'row'; label: string; table: string; values: Record<string, unknown> }

export function addToOutbox(staffId: string, task: NewTask) {
  const full = {
    ...task,
    id: crypto.randomUUID(),
    created: Date.now(),
    savedAt: serverNow().getTime(),
  } as OutboxTask
  writeOutbox(staffId, [...readOutbox(staffId), full])
}

export function removeFromOutbox(staffId: string, id: string) {
  writeOutbox(
    staffId,
    readOutbox(staffId).filter((task) => task.id !== id),
  )
}

export function markFailed(staffId: string, id: string, why: string) {
  writeOutbox(
    staffId,
    readOutbox(staffId).map((task) => (task.id === id ? { ...task, failed: why } : task)),
  )
}

// The entry reached the server as this row; only its saved time is left
// to tell. The note keeps no details: the values and the label are emptied.
export function markSent(staffId: string, id: string, sent: { table: string; rid: string }) {
  writeOutbox(
    staffId,
    readOutbox(staffId).map((task) => {
      if (task.id !== id) return task
      return { ...task, sent, label: '', values: {} }
    }),
  )
}

// Not used at sign out; kept for a deliberate clear.
export function wipeOutbox(staffId: string) {
  try {
    localStorage.removeItem(key(staffId))
  } catch {
    // Nothing to wipe.
  }
}

// ===== 3. Was this a network failure, not a refusal? =====
// supabase-js reports a dropped connection as an error with no database
// code, whose message mentions fetch. A refusal always carries a code.
export function isNetworkFailure(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  return !error.code && /fetch|network|load failed/i.test(error.message ?? '')
}
