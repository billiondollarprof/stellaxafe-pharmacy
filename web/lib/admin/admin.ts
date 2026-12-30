/*
 * lib/admin/admin.ts: everything the Staff screen reads and writes.
 *
 * Why: copied from the Rhema app's Admin. The admin invites staff, changes
 * a person's role, suspends, unsuspends or removes them with their own PIN,
 * and sees who is online and what each person did.
 *
 * Every change here goes through the database, which checks the admin, the
 * pharmacy and the PIN itself (supabase/migrations/..._foundation.sql). The
 * screen only asks.
 *
 * Never: decide here who is the admin, or check a PIN here. Never put a
 * customer's details into an activity line; a line names the record.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { HOSPITAL_TIME_ZONE as LOCAL_TIME_ZONE } from '../time/zone'

// ===== 1. Shapes =====
export type StaffRow = {
  id: string
  full_name: string
  email: string
  role: string
  can_admin: boolean
  is_active: boolean
  revoked_at: string | null
}

export type InviteRow = {
  id: number
  email: string
  full_name: string
  role: string
  can_admin: boolean
  created_at: string
  expires_at: string
  status: 'waiting' | 'accepted' | 'cancelled' | 'replaced'
}

export type SessionRow = {
  staff_id: string
  started_at: string
  last_seen_at: string
  ended_at: string | null
}

export type LogRow = {
  id: number
  happened_at: string
  actor_id: string | null
  action: string
  table_name: string
  record_id: string
  changed_fields: string[] | null
  // When it was first saved on a device with no network; happened_at is
  // when it was uploaded. Null for an entry saved at once.
  saved_on_device_at?: string | null
}

// ===== 2. Words for roles =====
// What each role may do, in the words the admin reads when inviting.
export const ROLES: [string, string, string][] = [
  ['owner', 'Store owner', 'Does everything: sells, receives stock, prices and staff'],
  [
    'pharmacist',
    'Pharmacist',
    'Sells. Receives stock too when there is no store owner, or with admin access',
  ],
  ['sales', 'Sales', 'Sells and takes the money. Never receives stock'],
  ['store_keeper', 'Store keeper', 'Receives stock and counts the shelves. Never sells'],
  ['admin', 'Admin', 'Receives stock, sets prices and invites staff. Never sells'],
]

// ===== 3. Reading =====
const STAFF_COLUMNS = 'id, full_name, email, role, can_admin, is_active, revoked_at'

export async function listStaff(client: SupabaseClient): Promise<StaffRow[]> {
  const { data } = await client.from('staff').select(STAFF_COLUMNS).order('full_name')
  return (data as unknown as StaffRow[] | null) ?? []
}

export async function listInvites(client: SupabaseClient): Promise<InviteRow[]> {
  const { data } = await client
    .from('staff_invites')
    .select('id, email, full_name, role, can_admin, created_at, expires_at, status')
    .in('status', ['waiting', 'cancelled'])
    .order('created_at', { ascending: false })
    .limit(100)
  return (data as unknown as InviteRow[] | null) ?? []
}

// Today, from midnight on this device's clock.
function startOfToday(): string {
  const midnight = new Date()
  midnight.setHours(0, 0, 0, 0)
  return midnight.toISOString()
}

export async function loadToday(
  client: SupabaseClient,
): Promise<{ sessions: SessionRow[]; lines: LogRow[] }> {
  const since = startOfToday()
  const [sessions, lines] = await Promise.all([
    client
      .from('staff_sessions')
      .select('staff_id, started_at, last_seen_at, ended_at')
      .or(`started_at.gte.${since},last_seen_at.gte.${since}`)
      .order('started_at'),
    client
      .from('activity_log')
      .select(
        'id, happened_at, actor_id, action, table_name, record_id, changed_fields, saved_on_device_at',
      )
      .gte('happened_at', since)
      .order('happened_at', { ascending: false })
      .limit(1000),
  ])
  return {
    sessions: (sessions.data as SessionRow[] | null) ?? [],
    lines: (lines.data as LogRow[] | null) ?? [],
  }
}

// ===== 3b. Who is online, and one person's whole history =====
// The app says "seen" every 3 minutes, so 5 minutes of quiet means offline
// (Anthony, 2026-11-30: "who is online and who is offline, and when they
// are seen last").
export const ONLINE_WITHIN_MS = 5 * 60 * 1000

export function isOnline(stretch: SessionRow | undefined, now = Date.now()): boolean {
  return (
    !!stretch &&
    !stretch.ended_at &&
    now - new Date(stretch.last_seen_at).getTime() < ONLINE_WITHIN_MS
  )
}

// Anyone not in the newest 600 stretches, looked up one by one and kept for
// 10 minutes: they have not been in lately, so their answer does not move
// (and if they come back, they are in the newest 600 again).
const OLDER_KEPT_MS = 10 * 60_000
const older = new Map<string, { stretch: SessionRow | null; at: number }>()

// The latest stretch of every staff member, keyed by their id.
// Fixed 2026-12-08 (request 302): it read only the newest 600 stretches, and
// a new stretch starts at every sign in, unlock and return after 10 minutes,
// so in a busy week anybody not in for a few days dropped out and showed
// "Not signed in yet". Now everybody named in staffIds is always found.
export async function loadLatestStretches(
  client: SupabaseClient,
  staffIds: string[] = [],
): Promise<Record<string, SessionRow>> {
  const { data } = await client
    .from('staff_sessions')
    .select('staff_id, started_at, last_seen_at, ended_at')
    .order('started_at', { ascending: false })
    .limit(600)
  const latest: Record<string, SessionRow> = {}
  for (const stretch of (data as SessionRow[] | null) ?? []) {
    if (!latest[stretch.staff_id]) latest[stretch.staff_id] = stretch
  }
  const missing = staffIds.filter((id) => {
    if (latest[id]) return false
    const kept = older.get(id)
    return !kept || Date.now() - kept.at > OLDER_KEPT_MS
  })
  await Promise.all(
    missing.map(async (id) => {
      const { data: one, error } = await client
        .from('staff_sessions')
        .select('staff_id, started_at, last_seen_at, ended_at')
        .eq('staff_id', id)
        .order('started_at', { ascending: false })
        .limit(1)
      // A failed look up is tried again next time, never kept as "never".
      if (!error)
        older.set(id, { stretch: (one as SessionRow[] | null)?.[0] ?? null, at: Date.now() })
    }),
  )
  for (const id of staffIds) {
    const kept = older.get(id)
    if (!latest[id] && kept?.stretch) latest[id] = kept.stretch
  }
  return latest
}

// One person's activity, newest first. Asks for one more than it shows, so
// the screen knows whether there is more to load.
export async function loadHistory(
  client: SupabaseClient,
  staffId: string,
  count: number,
): Promise<{ lines: LogRow[]; more: boolean; stretches: SessionRow[] }> {
  const [lines, stretches] = await Promise.all([
    client
      .from('activity_log')
      .select(
        'id, happened_at, actor_id, action, table_name, record_id, changed_fields, saved_on_device_at',
      )
      .eq('actor_id', staffId)
      .order('happened_at', { ascending: false })
      .limit(count + 1),
    client
      .from('staff_sessions')
      .select('staff_id, started_at, last_seen_at, ended_at')
      .eq('staff_id', staffId)
      .order('started_at', { ascending: false })
      .limit(300),
  ])
  const all = (lines.data as LogRow[] | null) ?? []
  return {
    lines: all.slice(0, count),
    more: all.length > count,
    stretches: (stretches.data as SessionRow[] | null) ?? [],
  }
}

// ===== 4. Invitations =====
export type InviteForm = {
  email: string
  full_name: string
  role: string
  can_admin: boolean
}

// What the database answered, in words for the admin.
const INVITE_WORDS: Record<string, string> = {
  invited: '',
  already_sent: '',
  already_staff: 'This email already belongs to a staff member.',
  not_available: 'This email cannot be invited. Use another email for this person.',
  suspended: 'This person is suspended. Open them in Staff and tap Unsuspend instead.',
  already_invited: 'This email already has a waiting invitation.',
  still_waiting: 'This invitation is still waiting. It has not run out yet.',
  not_needed: 'This invitation was already used.',
}

// Returns null when it worked, or the words to show.
export async function inviteStaff(client: SupabaseClient, form: InviteForm) {
  const { data, error } = await client.rpc('invite_staff', {
    person_email: form.email,
    person_name: form.full_name,
    person_role: form.role,
    gives_admin: form.can_admin,
  })
  if (error?.message.startsWith('Only the store owner'))
    return 'Only a store owner can invite another store owner.'
  if (error) return 'The invitation could not be saved. Check the internet and try again.'
  return INVITE_WORDS[data as string] || null
}

export async function sendInviteAgain(client: SupabaseClient, inviteId: number) {
  const { data, error } = await client.rpc('send_invite_again', { invite_id: inviteId })
  if (error) return 'It could not be sent again. Check the internet and try again.'
  return INVITE_WORDS[data as string] || null
}

// Emails the invitation (2026-11-07). The Worker checks, as this admin,
// that a waiting invitation exists for the email, then sends it through
// Resend. Returns null when the email went, or the words to show.
export async function emailInvite(client: SupabaseClient, email: string): Promise<string | null> {
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (!token) return 'Please sign in again.'
  try {
    const response = await fetch('/api/invites/email', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (response.ok) return null
  } catch {
    // No network: fall through to the words below.
  }
  return 'The invitation is saved, but the email did not go. Copy the link below and send it another way.'
}

// The link in the invitation: the sign in page with the email already
// typed in. The email rides after the #, so it never reaches a server log.
export function inviteLink(email: string): string {
  return `${window.location.origin}/sign-in/#email=${encodeURIComponent(email)}`
}

export type InviteState = 'waiting' | 'expired' | 'cancelled'

export function inviteState(invite: InviteRow): InviteState {
  if (invite.status === 'cancelled') return 'cancelled'
  return new Date(invite.expires_at).getTime() > Date.now() ? 'waiting' : 'expired'
}

// "Runs out in 71 hours", "Runs out in 40 minutes".
export function timeLeftWords(expiresAt: string): string {
  const minutes = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000))
  if (minutes >= 120) return `Runs out in ${Math.floor(minutes / 60)} hours`
  if (minutes >= 60) return 'Runs out in 1 hour'
  return `Runs out in ${minutes} minutes`
}

// ===== 5. Changes that need the admin's PIN =====
// Answers: null when it worked, 'locked' when 5 wrong PINs locked the
// admin out (they must sign in again), or the words to show.
export type PinResult = null | 'locked' | string

function pinWords(answer: string): PinResult {
  if (answer === 'done' || answer === 'cancelled' || answer === 'already') return null
  if (answer === 'locked') return 'locked'
  if (answer === 'wrong_pin') return 'That PIN is not right. Try again.'
  if (answer === 'not_yourself') return 'You cannot suspend your own account.'
  if (answer === 'last_admin') {
    return 'A place needs at least one admin. Give somebody else admin access first.'
  }
  return 'That did not work. Try again.'
}

export async function changeAccess(
  client: SupabaseClient,
  person: string,
  change: 'suspend' | 'unsuspend' | 'revoke',
  pin: string,
): Promise<PinResult> {
  const { data, error } = await client.rpc('change_staff_access', { person, change, pin })
  if (error) {
    return 'That did not work. Check the internet and try again.'
  }
  return pinWords(data as string)
}

export async function cancelInvite(
  client: SupabaseClient,
  inviteId: number,
  pin: string,
): Promise<PinResult> {
  const { data, error } = await client.rpc('cancel_invite', { invite_id: inviteId, pin })
  if (error) return 'That did not work. Check the internet and try again.'
  return pinWords(data as string)
}

// ===== 6. A person's name and role =====
export async function saveStaff(
  client: SupabaseClient,
  id: string,
  change: { full_name?: string; role: string; can_admin: boolean },
): Promise<string | null> {
  const { error } = await client.from('staff').update(change).eq('id', id)
  if (!error) return null
  if (error.message === 'A place needs at least one admin') return pinWords('last_admin')
  if (error.message === 'You cannot change your own role')
    return 'You cannot change your own role. Ask somebody else with admin access.'
  if (error.message.startsWith('Only the store owner')) return 'Only a store owner can do this.'
  return 'The change could not be saved. Check the internet and try again.'
}

// ===== 7. The activity log in plain words =====
// What a line says, e.g. "Updated a staff member: role". It names the
// record, never a customer.
const THINGS: Record<string, string> = {
  places: 'the profile',
  staff: 'a staff member',
  staff_invites: 'an invitation',
  medicines: 'a medicine',
  medicine_barcodes: 'a barcode',
  stock_batches: 'stock in the store',
  stock_changes: 'a count of the shelf',
}

// "10:02", or "Mon 7 Dec, 10:02" when it is not the day it was uploaded,
// on the pharmacy's clock (Nigeria).
function deviceTime(saved: string, uploaded: string): string {
  const day = (when: string) =>
    new Date(when).toLocaleDateString('en-GB', {
      timeZone: LOCAL_TIME_ZONE,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  const time = (when: string) =>
    new Date(when).toLocaleTimeString('en-GB', {
      timeZone: LOCAL_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
    })
  return day(saved) === day(uploaded) ? time(saved) : `${day(saved)}, ${time(saved)}`
}

// An entry saved with no network keeps when it was
// saved on the device and when it was uploaded. The line itself reads as a
// normal save; these words show only when the line is tapped open.
export function deviceNote(line: LogRow): string | null {
  if (!line.saved_on_device_at) return null
  const saved = deviceTime(line.saved_on_device_at, line.happened_at)
  const uploaded = deviceTime(line.happened_at, line.happened_at)
  return `Saved on the device at ${saved} with no network. Uploaded at ${uploaded}.`
}

// How long ago, short ("6 hrs, 20 mins ago"). Never
// seconds: 1 min at least. Hours keep their minutes, days keep their hours;
// weeks, months and years stand alone ("1 week ago", never "1 week, 2 days").
export function agoWords(when: string, now = Date.now()): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const minutes = Math.max(1, Math.floor((now - new Date(when).getTime()) / 60_000))
  if (minutes < 60) return `${count(minutes, 'min')} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const left = minutes % 60
    return left ? `${count(hours, 'hr')}, ${count(left, 'min')} ago` : `${count(hours, 'hr')} ago`
  }
  const days = Math.floor(hours / 24)
  if (days < 7) {
    const left = hours % 24
    return left ? `${count(days, 'day')}, ${count(left, 'hr')} ago` : `${count(days, 'day')} ago`
  }
  if (days < 30) return `${count(Math.floor(days / 7), 'week')} ago`
  if (days < 365) return `${count(Math.floor(days / 30), 'month')} ago`
  return `${count(Math.floor(days / 365), 'year')} ago`
}

// The whole line, for when it is tapped open. The device and
// upload times come at the end of a line saved with no network.
export function fullLineWords(line: LogRow): string {
  const note = deviceNote(line)
  return note ? `${lineWords(line)}. ${note}` : lineWords(line)
}

export function lineWords(line: LogRow): string {
  const fields = (line.changed_fields ?? []).map((field) => field.replace(/_/g, ' '))
  const what = fields.length ? `: ${fields.join(', ')}` : ''
  const thing = THINGS[line.table_name] ?? line.table_name.replace(/_/g, ' ')
  return line.action === 'insert' ? `Added ${thing}` : `Updated ${thing}${what}`
}
