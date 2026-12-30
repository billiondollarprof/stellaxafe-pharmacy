/*
 * app/admin/_parts/InviteTab.tsx: invite a new staff member, and the
 * invitations still open.
 *
 * Why: copied from the Rhema app's Invite (Anthony, 2026-10-30): the
 * invitation is a link that opens sign in with the email already typed in,
 * but "if they do not click the link, they can still type in the email".
 * It lasts 72 hours; the admin sees when an invitation has expired and can
 * send it again. Cancelling asks for the admin's PIN. The role is picked
 * from buttons that say what each person can do.
 *
 * Saving the invitation also emails it (2026-11-07, through the Worker and
 * Resend). Each invitation keeps a "Copy link" button too, for when the
 * email does not arrive and the link goes another way, such as WhatsApp.
 *
 * Never: show an invitation as waiting once it has run out.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import RolePicker from './RolePicker'
import AdminAccess from './AdminAccess'
import PinCheck from './PinCheck'
import styles from './admin.module.css'
import Icon from '@/components/shell/Icon'
import {
  cancelInvite,
  emailInvite,
  inviteLink,
  inviteStaff,
  inviteState,
  sendInviteAgain,
  timeLeftWords,
  type InviteRow,
} from '@/lib/admin/admin'
import { rightsOf } from '@/lib/auth/rights'
import { useAuth } from '@/lib/auth/session'
import { roleLabel } from '@/lib/auth/roles'

// ===== 1. The tab: the form, then the open invitations =====
export default function InviteTab({
  client,
  invites,
  reload,
}: {
  client: SupabaseClient
  invites: InviteRow[]
  reload: () => Promise<void>
}) {
  return (
    <div className={styles.split}>
      <InviteForm client={client} reload={reload} />
      <Invitations client={client} invites={invites} reload={reload} />
    </div>
  )
}

// ===== 2. The form =====
function InviteForm({ client, reload }: { client: SupabaseClient; reload: () => Promise<void> }) {
  const { staff } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  // Sales is the most common new person in a pharmacy, so it opens there.
  const [role, setRole] = useState('sales')
  const [admin, setAdmin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)

  const cleanEmail = email.trim().toLowerCase()
  const ready = name.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)

  async function send() {
    setBusy(true)
    setError(null)
    const problem = await inviteStaff(client, {
      email: cleanEmail,
      full_name: name.trim(),
      role,
      can_admin: admin,
    })
    if (problem) {
      setBusy(false)
      setError(problem)
      return
    }
    // Saved. Now email it; if the email fails, the link can still be copied.
    const emailProblem = await emailInvite(client, cleanEmail)
    setBusy(false)
    if (emailProblem) setError(emailProblem)
    else setSent(cleanEmail)
    setName('')
    setEmail('')
    setAdmin(false)
    await reload()
  }

  return (
    <div className={styles.card}>
      <div className={styles.sectionHead}>
        <i>
          <Icon name="reg" size={20} />
        </i>
        <div>
          <b>Invite a new staff member</b>
          <small>They sign in with a code sent to this email</small>
        </div>
      </div>

      <div className={styles.fields}>
        <div className={styles.field}>
          <label htmlFor="invite-name">Full name</label>
          <input
            id="invite-name"
            className={styles.input}
            placeholder="e.g. Chioma Eze"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="invite-email">Email</label>
          <input
            id="invite-email"
            className={styles.input}
            type="email"
            inputMode="email"
            placeholder="name@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
      </div>

      <RolePicker value={role} onChange={setRole} owner={rightsOf(staff).make_owner} />
      <AdminAccess role={role} on={admin} onChange={setAdmin} />

      {error ? <p className={styles.error}>{error}</p> : null}
      {sent ? (
        <p className={styles.good}>
          Invitation emailed to {sent}. It lasts 72 hours. Ask them to check spam too.
        </p>
      ) : null}

      <button
        className={`${styles.button} ${styles.primary} ${styles.send}`}
        onClick={send}
        disabled={!ready || busy}
      >
        {busy ? 'Sending…' : 'Send invitation'}
      </button>
    </div>
  )
}

// ===== 3. The open invitations =====
const STATE_TAG = {
  waiting: ['Waiting', styles.tagGreen],
  expired: ['Expired', styles.tagRed],
  cancelled: ['Cancelled', styles.tagGrey],
} as const

function Invitations({
  client,
  invites,
  reload,
}: {
  client: SupabaseClient
  invites: InviteRow[]
  reload: () => Promise<void>
}) {
  const [cancelling, setCancelling] = useState<InviteRow | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  const [shownLink, setShownLink] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function copy(invite: InviteRow) {
    try {
      await navigator.clipboard.writeText(inviteLink(invite.email))
      setCopied(invite.id)
      setShownLink(null)
    } catch {
      // Copying is blocked here: show the link so it can be selected.
      setShownLink(invite.id)
    }
  }

  async function again(invite: InviteRow) {
    setError(null)
    const problem = await sendInviteAgain(client, invite.id)
    if (problem) setError(problem)
    else {
      const emailProblem = await emailInvite(client, invite.email)
      if (emailProblem) setError(emailProblem)
    }
    await reload()
  }

  return (
    <div className={styles.card}>
      <h3>Invitations</h3>
      {invites.length === 0 ? <p className={styles.muted}>No open invitations.</p> : null}
      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.list}>
        {invites.map((invite) => {
          const state = inviteState(invite)
          const [words, colour] = STATE_TAG[state]
          return (
            <div key={invite.id} className={styles.row}>
              <span className={styles.rowText}>
                <b>{invite.full_name}</b>
                <small>
                  {invite.email} · {roleLabel(invite.role, invite.can_admin)}
                </small>
                <small>
                  {state === 'waiting'
                    ? timeLeftWords(invite.expires_at)
                    : state === 'expired'
                      ? 'The link no longer works. Send it again.'
                      : 'The link no longer works.'}
                </small>
              </span>
              <span className={`${styles.tag} ${colour}`}>{words}</span>
              <div className={styles.buttons}>
                {state === 'waiting' ? (
                  <>
                    <button
                      className={`${styles.button} ${styles.small}`}
                      onClick={() => copy(invite)}
                    >
                      {copied === invite.id ? 'Copied' : 'Copy link'}
                    </button>
                    <button
                      className={`${styles.button} ${styles.small} ${styles.danger}`}
                      onClick={() => setCancelling(invite)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    className={`${styles.button} ${styles.small} ${styles.primary}`}
                    onClick={() => again(invite)}
                  >
                    Send again
                  </button>
                )}
              </div>
              {shownLink === invite.id ? (
                <div className={styles.link}>{inviteLink(invite.email)}</div>
              ) : null}
            </div>
          )
        })}
      </div>

      {cancelling ? (
        <PinCheck
          title={`Cancel the invitation for ${cancelling.full_name}?`}
          explain="The link stops working. You can invite them again later."
          action="Cancel invitation"
          serious
          run={(pin) => cancelInvite(client, cancelling.id, pin)}
          onDone={async () => {
            setCancelling(null)
            await reload()
          }}
          onCancel={() => setCancelling(null)}
        />
      ) : null}
    </div>
  )
}
