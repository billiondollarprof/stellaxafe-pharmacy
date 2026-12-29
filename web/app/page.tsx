/*
 * app/page.tsx: Home, the first screen after signing in.
 *
 * Why: the same shape as the Rhema app's Home. Top to bottom:
 *   1. the greeting, with the person's role and their pharmacy;
 *   2. the four big buttons for this role;
 *   3. the count tiles.
 * The day's sales, low stock and medicines close to expiry join it as each
 * part of the app is built (docs/PLAN.md, section 4).
 *
 * Never: show anything to somebody who is not signed in and unlocked. The
 * page sends them to the sign in or lock page first, and the database
 * refuses them anyway.
 */
'use client'

import AppShell from '@/components/shell/AppShell'
import { quickFor } from '@/components/shell/buttons'
import CountTiles from './_home/CountTiles'
import QuickActions from './_home/QuickActions'
import styles from './_home/home.module.css'
import { roleLabel } from '@/lib/auth/roles'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { canManage } from '@/lib/medicines/medicines'
import { hasPart } from '@/lib/setup/kinds'

// ===== 1. Good morning, afternoon or evening =====
function greetingWord() {
  const hour = new Date().getHours()
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
}

// ===== 2. The page =====
export default function HomePage() {
  const auth = useAuth()
  useRightPage(auth.status, '/')
  const { client, staff } = auth

  if (auth.status !== 'ready' || !staff || !client) return <div className={styles.page} />

  return (
    <AppShell>
      <div className={styles.page}>
        <div className={styles.greeting}>
          <h2>
            Good {greetingWord()}, {staff.full_name}
          </h2>
          <span>
            {roleLabel(staff.role, staff.can_admin)}
            {staff.place ? ` · ${staff.place.name}` : ''}
          </span>
        </div>
        <QuickActions buttons={quickFor(staff)} />
        {hasPart(staff.place?.kind, 'medicines') ? (
          <CountTiles
            client={client}
            staffId={staff.id}
            manager={canManage(staff.role, staff.can_admin)}
          />
        ) : null}
      </div>
    </AppShell>
  )
}
