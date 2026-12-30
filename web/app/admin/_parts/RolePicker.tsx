/*
 * app/admin/_parts/RolePicker.tsx: the roles as buttons to tap, used
 * on the invite form and when the admin changes a person.
 *
 * Why: pick, never type (CLAUDE.md section 7). Five choices are quick
 * buttons, each saying in plain words what that person can do.
 *
 * Never: treat the choice as the access itself. The database stores the
 * role and checks it on every read and change.
 */
'use client'

import styles from './admin.module.css'
import { ROLES } from '@/lib/admin/admin'

export default function RolePicker({
  value,
  onChange,
  owner,
  label = 'Role',
}: {
  value: string
  onChange: (role: string) => void
  // May this person make a store owner? (request 387)
  owner: boolean
  label?: string
}) {
  return (
    <div className={styles.roles} role="radiogroup" aria-label={label}>
      {ROLES.filter(([key]) => key !== 'owner' || owner || value === 'owner').map(
        ([key, words, does]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            className={`${styles.roleChoice} ${value === key ? styles.roleOn : ''}`}
            onClick={() => onChange(key)}
          >
            <b>{words}</b>
            <small>{does}</small>
          </button>
        ),
      )}
    </div>
  )
}
