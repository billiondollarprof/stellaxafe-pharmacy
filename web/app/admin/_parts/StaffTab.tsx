/*
 * app/admin/_parts/StaffTab.tsx: every staff member, online or offline, their history, and changing one.
 *
 * Why: copied from the Rhema app's Admin (Anthony, 2026-10-30): the admin
 * can change anybody's role and can switch a person off. Suspend keeps the
 * account ("suspend does not mean the person will have to get a new
 * invitation"). Revoke ends it; the person can be invited again and starts
 * fresh. All three ask for the admin's PIN.
 *
 * Any admin may remove anybody, and may remove themselves, each with their own
 * PIN (request 357, 2026-12-22). The database keeps the last admin in.
 *
 * Nobody changes their own role, and only a store owner changes a store owner
 * (request 387). The database refuses both too.
 *
 * Never: offer suspend on the admin's own row, or let them untick their own
 * admin access there (the database refuses both too). Never
 * change a person without the Save button or the PIN box.
 */
'use client'

import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import RolePicker from './RolePicker'
import AdminAccess from './AdminAccess'
import PersonHistory, { seenWords } from './PersonHistory'
import SeenTag from './SeenTag'
import PinCheck from './PinCheck'
import styles from './admin.module.css'
import PersonBadge from '@/components/auth/PersonBadge'
import {
  changeAccess,
  isOnline,
  loadLatestStretches,
  saveStaff,
  type SessionRow,
  type StaffRow,
} from '@/lib/admin/admin'
import { rightsOf } from '@/lib/auth/rights'
import { alwaysAdmin, roleLabel } from '@/lib/auth/roles'
import { useAuth } from '@/lib/auth/session'

type Change = 'suspend' | 'unsuspend' | 'revoke'

// ===== 1. The words for each change =====
const CHANGE_WORDS: Record<Change, { action: string; explain: string; serious: boolean }> = {
  suspend: {
    action: 'Suspend',
    explain: 'They cannot sign in until you unsuspend them. Nothing they did is lost.',
    serious: true,
  },
  unsuspend: {
    action: 'Unsuspend',
    explain: 'They can sign in again with their email.',
    serious: false,
  },
  revoke: {
    action: 'Revoke',
    explain:
      'Their access ends. To bring them back, invite them again and they start fresh with a new PIN. Nothing they did is lost.',
    serious: true,
  },
}

export function staffState(person: StaffRow): 'active' | 'suspended' | 'revoked' {
  if (person.revoked_at) return 'revoked'
  return person.is_active ? 'active' : 'suspended'
}

const STATE_TAG = {
  active: ['Active', styles.tagGreen],
  suspended: ['Suspended', styles.tagAmber],
  revoked: ['Revoked', styles.tagGrey],
} as const

// ===== 2. The list =====
// "today 10:02" as "Today 10:02", at the start of a line.
const capitalise = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

export default function StaffTab({
  client,
  myId,
  staff,
  reload,
}: {
  client: SupabaseClient
  myId: string
  staff: StaffRow[]
  reload: () => Promise<void>
}) {
  const [chosenId, setChosenId] = useState<string | null>(null)
  // Who is online: the latest stretch of everybody, asked again every 15
  // seconds while this tab is open.
  const [stretches, setStretches] = useState<Record<string, SessionRow>>({})
  useEffect(() => {
    let current = true
    const ask = async () => {
      const found = await loadLatestStretches(
        client,
        staff.map((person) => person.id),
      )
      if (current) setStretches(found)
    }
    void ask()
    const timer = window.setInterval(() => void ask(), 15_000)
    return () => {
      current = false
      window.clearInterval(timer)
    }
  }, [client, staff])
  const [editing, setEditing] = useState(false)
  const chosen = staff.find((person) => person.id === chosenId) ?? null

  return (
    <div className={styles.split}>
      <div className={styles.card}>
        <h3>Staff ({staff.length})</h3>
        <div className={styles.list}>
          {staff.map((person) => {
            const state = staffState(person)
            const stretch = stretches[person.id]
            const online = isOnline(stretch)
            // Active is the account; what Anthony wants to see on the list
            // is online, or when last seen. Suspended
            // and revoked still show.
            const [words, colour] = STATE_TAG[state]
            return (
              <button
                key={person.id}
                className={styles.row}
                aria-current={person.id === chosenId}
                onClick={() => {
                  setChosenId(person.id)
                  setEditing(false)
                }}
              >
                <PersonBadge name={person.full_name} />
                <span className={styles.rowText}>
                  <b>{person.full_name}</b>
                  <small>{roleLabel(person.role, person.can_admin)}</small>
                  <small>
                    {online
                      ? 'Signed in now'
                      : stretch
                        ? // The badge says how long ago; this says when.
                          capitalise(seenWords(stretch.ended_at ?? stretch.last_seen_at))
                        : 'Invited, never signed in'}
                  </small>
                </span>
                {state === 'active' ? (
                  <SeenTag
                    online={online}
                    seen={stretch ? (stretch.ended_at ?? stretch.last_seen_at) : null}
                  />
                ) : (
                  <span className={`${styles.tag} ${colour}`}>{words}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {chosen ? (
        <div>
          <HistoryScroll key={`h-${chosen.id}`}>
            <PersonHistory
              client={client}
              person={chosen}
              stretch={stretches[chosen.id]}
              editing={editing}
              onEdit={() => setEditing(!editing)}
            />
          </HistoryScroll>
          {editing ? (
            <PersonEditor
              // A new key per person starts the form fresh.
              key={chosen.id}
              client={client}
              person={chosen}
              isMe={chosen.id === myId}
              reload={reload}
            />
          ) : null}
        </div>
      ) : (
        <div className={styles.card}>
          <p className={styles.muted}>Tap a name to see what they did.</p>
        </div>
      )}
    </div>
  )
}

// On a phone the history sits under the list, so bring it into view.
function HistoryScroll({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (window.innerWidth >= 900) return
    // A moment later, so the card is on the screen before it is scrolled to.
    const timer = window.setTimeout(
      () => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      150,
    )
    return () => window.clearTimeout(timer)
  }, [])
  return <div ref={box}>{children}</div>
}

// ===== 3. One person: role, and the PIN changes =====
function PersonEditor({
  client,
  person,
  isMe,
  reload,
}: {
  client: SupabaseClient
  person: StaffRow
  isMe: boolean
  reload: () => Promise<void>
}) {
  const auth = useAuth()
  const [role, setRole] = useState(person.role)
  const [admin, setAdmin] = useState(person.can_admin)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ good: boolean; text: string } | null>(null)
  const [asking, setAsking] = useState<Change | null>(null)
  const state = staffState(person)

  // On a phone the editor sits under the list, so bring it into view.
  const card = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (window.innerWidth < 900)
      card.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const rights = rightsOf(auth.staff)
  // Why this person's role is not mine to change, or null when it is.
  const closed =
    isMe && !rights.change_own_role
      ? 'You cannot change your own role. Somebody else with admin access can.'
      : !isMe && person.role === 'owner' && auth.staff?.role !== 'owner'
        ? 'Only a store owner can change a store owner.'
        : null
  const access = alwaysAdmin(role) || admin
  const changed = role !== person.role || access !== person.can_admin

  async function save() {
    setBusy(true)
    setMessage(null)
    const problem = await saveStaff(client, person.id, {
      role,
      can_admin: access,
    })
    if (!problem) {
      await reload()
      // A new store owner changes what the others may do, me included.
      await auth.refreshStaff()
    }
    setBusy(false)
    setMessage(problem ? { good: false, text: problem } : { good: true, text: 'Saved.' })
  }

  return (
    <div className={styles.card} ref={card}>
      <div className={styles.sectionHead}>
        <PersonBadge name={person.full_name} />
        <div>
          <b>{person.full_name}</b>
          <small>{person.email}</small>
        </div>
      </div>

      {state === 'revoked' ? (
        <p className={styles.muted}>
          Revoked. To bring them back, invite them again from the Invite tab.
        </p>
      ) : closed ? (
        <p className={styles.muted}>{closed}</p>
      ) : (
        <>
          <RolePicker value={role} onChange={setRole} owner={rights.make_owner} />
          <AdminAccess role={role} on={admin} onChange={setAdmin} fixed={isMe} />
          {message ? (
            <p className={message.good ? styles.good : styles.error}>{message.text}</p>
          ) : null}
          <div className={styles.buttons}>
            <button
              className={`${styles.button} ${styles.primary}`}
              onClick={save}
              disabled={busy || !changed}
            >
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </>
      )}

      {/* ----- Suspend, unsuspend, revoke; on your own row, only leaving ----- */}
      {isMe ? (
        <div className={styles.buttons}>
          <button
            className={`${styles.button} ${styles.danger}`}
            onClick={() => setAsking('revoke')}
          >
            Remove myself
          </button>
        </div>
      ) : closed ? null : (
        <div className={styles.buttons}>
          {state === 'active' ? (
            <button
              className={`${styles.button} ${styles.danger}`}
              onClick={() => setAsking('suspend')}
            >
              Suspend
            </button>
          ) : null}
          {state === 'suspended' ? (
            <button className={styles.button} onClick={() => setAsking('unsuspend')}>
              Unsuspend
            </button>
          ) : null}
          {state !== 'revoked' ? (
            <button
              className={`${styles.button} ${styles.danger}`}
              onClick={() => setAsking('revoke')}
            >
              Revoke
            </button>
          ) : null}
        </div>
      )}

      {asking ? (
        <PinCheck
          title={isMe ? 'Remove yourself?' : `${CHANGE_WORDS[asking].action} ${person.full_name}?`}
          explain={
            isMe
              ? 'You are signed out and lose your access. Only another admin can invite you back.'
              : CHANGE_WORDS[asking].explain
          }
          action={isMe ? 'Remove myself' : CHANGE_WORDS[asking].action}
          serious={CHANGE_WORDS[asking].serious}
          run={(pin) => changeAccess(client, person.id, asking, pin)}
          onDone={async () => {
            setAsking(null)
            if (isMe) {
              await auth.signOut()
              return
            }
            await reload()
            await auth.refreshStaff()
          }}
          onCancel={() => setAsking(null)}
        />
      ) : null}
    </div>
  )
}
