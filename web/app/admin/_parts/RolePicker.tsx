/*
 * app/admin/_parts/RolePicker.tsx: the three roles as buttons to tap, used
 * on the invite form and when the admin changes a person.
 *
 * Why: pick, never type (CLAUDE.md section 7). Three choices are quick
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
  label = 'Role',
}: {
  value: string
  onChange: (role: string) => void
  label?: string
}) {
  return (
    <div className={styles.roles} role="radiogroup" aria-label={label}>
      {ROLES.map(([key, words, does]) => (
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
      ))}
    </div>
  )
}
