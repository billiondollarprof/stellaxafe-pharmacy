/*
 * app/admin/_parts/AdminAccess.tsx: the "Admin access" tick, under the roles
 * on the invite form and when the admin changes a person.
 *
 * Why: Anthony, 2026-12-22 (request 357): "it sees you as what you are, and
 * then treat you as someone who has this particular role, but then has admin
 * access." So a pharmacist with admin access stays a pharmacist.
 *
 * Never: show it for the role Admin, which always has the access. Never treat
 * the tick as the access itself: the database stores it and checks it.
 */
'use client'

import styles from './admin.module.css'

export default function AdminAccess({
  role,
  on,
  onChange,
  fixed = false,
}: {
  role: string
  on: boolean
  onChange: (on: boolean) => void
  // On the admin's own row it shows, ticked, and does not change.
  fixed?: boolean
}) {
  if (role === 'admin') return null
  return (
    <label className={styles.adminTick}>
      <input
        type="checkbox"
        checked={on}
        disabled={fixed}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <b>Admin access too</b>
        <small>Invites and removes staff, and sees what everybody did</small>
      </span>
    </label>
  )
}
