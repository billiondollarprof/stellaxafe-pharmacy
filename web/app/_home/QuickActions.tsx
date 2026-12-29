/*
 * app/_home/QuickActions.tsx: the four big buttons at the top of Home.
 *
 * Why: the same as the Rhema app: each role gets the four jobs it does all
 * day (components/shell/buttons.ts says which). A part that is not built yet
 * keeps its full colour and wears "Soon" (Anthony, 2026-12-29: "I do not even
 * like the interface. It's gray"), and a tap says so.
 *
 * Never: let a button do nothing in silence.
 */
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Button } from '@/components/shell/buttons'
import Icon from '@/components/shell/Icon'
import styles from './home.module.css'

export default function QuickActions({ buttons }: { buttons: Button[] }) {
  const router = useRouter()
  const [soon, setSoon] = useState<string | null>(null)
  return (
    <div>
      <div className={styles.actions}>
        {buttons.map((button) => (
          <button
            key={button.label}
            type="button"
            className={styles.action}
            style={{ '--c': button.colour } as React.CSSProperties}
            onClick={() => (button.ready ? router.push(button.href) : setSoon(button.label))}
          >
            <span>
              <Icon name={button.icon} size={26} />
            </span>
            {button.label}
            {!button.ready ? <span className={styles.soonTag}>Soon</span> : null}
          </button>
        ))}
      </div>
      {soon ? (
        <p className={styles.soonLine} role="status">
          {soon} opens here soon.
        </p>
      ) : null}
    </div>
  )
}
