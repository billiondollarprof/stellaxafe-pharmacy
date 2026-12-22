/*
 * app/_home/QuickActions.tsx: the four big buttons at the top of Home.
 *
 * Why: the same as the Rhema app: each role gets its four most used jobs,
 * so nobody hunts through menus. A button whose part of the app is not
 * built yet shows "Soon" and cannot be pressed; set `ready` when it is.
 *
 * Never: let a button look pressable when it does nothing.
 */
'use client'

import { useRouter } from 'next/navigation'
import { hasPart } from '@/lib/setup/kinds'
import Icon from '@/components/shell/Icon'
import styles from './home.module.css'

// ===== 1. The four buttons for each role =====
type Action = { icon: string; label: string; colour: string; ready: boolean; go: string }

const SELL: Action = { icon: 'cart', label: 'Sell', colour: '#1976d2', ready: false, go: '/sell/' }
const STOCK: Action = {
  icon: 'box',
  label: 'Stock',
  colour: '#00897b',
  ready: false,
  go: '/stock/',
}
const STOCK_IN: Action = {
  icon: 'download',
  label: 'Stock in',
  colour: '#7e57c2',
  ready: false,
  go: '/stock/in/',
}
const ORDERS: Action = {
  icon: 'truck',
  label: 'Orders',
  colour: '#fb8c00',
  ready: false,
  go: '/orders/',
}
const REPORTS: Action = {
  icon: 'chart',
  label: 'Reports',
  colour: '#546e7a',
  ready: false,
  go: '/reports/',
}
const INVITE: Action = {
  icon: 'users',
  label: 'Invite staff',
  colour: '#546e7a',
  ready: true,
  go: '/admin/?tab=invite',
}

const BY_ROLE: Record<string, Action[]> = {
  admin: [SELL, STOCK, REPORTS, INVITE],
  pharmacist: [SELL, STOCK, STOCK_IN, ORDERS],
  sales: [SELL, STOCK],
  store_keeper: [STOCK, STOCK_IN, ORDERS],
}

// ===== 2. The buttons =====
// Selling and stock belong to a place with medicines. A place without them
// (a laboratory) keeps only the buttons for staff, until its own part is
// built (request 357).
export default function QuickActions({ role, kind }: { role: string; kind: string | undefined }) {
  const router = useRouter()
  const all = BY_ROLE[role] ?? BY_ROLE.sales
  const actions = hasPart(kind, 'medicines') ? all : all.filter((action) => action === INVITE)
  return (
    <div className={styles.actions}>
      {actions.map((action) => (
        <button
          key={action.label}
          className={styles.action}
          style={{ '--c': action.colour } as React.CSSProperties}
          disabled={!action.ready}
          onClick={() => router.push(action.go)}
        >
          <span>
            <Icon name={action.icon} size={26} />
          </span>
          {action.label}
          {!action.ready ? <span className={styles.soonTag}>Soon</span> : null}
        </button>
      ))}
    </div>
  )
}
