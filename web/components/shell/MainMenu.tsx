/*
 * components/shell/MainMenu.tsx: the menu button (three lines) at the right
 * of the top bar, and the list it opens.
 *
 * Why: the same menu as the Rhema app, which keeps the top bar clean. Behind
 * it: the parts of the app that are not in this person's bar (request 375),
 * then Lock screen, the installation guide, the dark look and Sign out.
 *
 * Never: sign out without saying what is still waiting to send.
 */
'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { Button } from './buttons'
import Icon from './Icon'
import styles from './AppShell.module.css'
import { useAuth } from '@/lib/auth/session'
import { readOutbox } from '@/lib/offline/outbox'
import { readWaiting } from '@/lib/sell/waiting'
import { currentTheme, setTheme, type Theme } from '@/lib/theme/theme'

export default function MainMenu({ buttonClass, items }: { buttonClass: string; items: Button[] }) {
  const auth = useAuth()
  const [open, setOpen] = useState(false)
  // The look on this device: light or dark (request 196g).
  const [theme, setThemeShown] = useState<Theme>(() => currentTheme())
  const box = useRef<HTMLDivElement | null>(null)

  // ===== 1. A tap outside the list, or Escape, shuts it =====
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  // ===== 2. The button and the list =====
  return (
    <div className={styles.menuWrap} ref={box}>
      <button
        className={buttonClass}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="main-menu"
        aria-label="Menu"
      >
        <Icon name="menu" size={18} />
      </button>

      {open ? (
        <div id="main-menu" className={styles.menuPanel} role="menu">
          {items.map((item) => (
            <Link
              key={item.href}
              className={styles.menuItem}
              role="menuitem"
              href={item.href}
              onClick={() => setOpen(false)}
            >
              <Icon name={item.icon} size={18} />
              {item.label}
            </Link>
          ))}
          {items.length > 0 ? <hr className={styles.menuLine} /> : null}
          <button
            className={styles.menuItem}
            role="menuitem"
            onClick={() => {
              setOpen(false)
              auth.lock()
            }}
          >
            <Icon name="lock" size={18} />
            Lock screen
          </button>
          <Link
            className={styles.menuItem}
            role="menuitem"
            href="/install/"
            onClick={() => setOpen(false)}
          >
            <Icon name="guide" size={18} />
            Installation guide
          </Link>
          {/* Dark look on or off, kept on this device (request 196g). */}
          <button
            className={styles.menuItem}
            role="menuitemcheckbox"
            aria-checked={theme === 'dark'}
            onClick={() => {
              const next: Theme = theme === 'dark' ? 'light' : 'dark'
              setTheme(next)
              setThemeShown(next)
            }}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            {theme === 'dark' ? 'Light look' : 'Dark look'}
          </button>
          <hr className={styles.menuLine} />
          <button
            className={`${styles.menuItem} ${styles.menuRed}`}
            role="menuitem"
            onClick={() => {
              // Things still waiting to send are kept on this device and sent
              // when this person signs in here again (request 224): say so.
              const waiting = auth.staff
                ? readOutbox(auth.staff.id).length + readWaiting(auth.staff.id).length
                : 0
              if (
                waiting > 0 &&
                !window.confirm(
                  `You have ${waiting === 1 ? '1 entry' : `${waiting} entries`} not sent yet, because of the network. ${waiting === 1 ? 'It stays' : 'They stay'} on this device and ${waiting === 1 ? 'is' : 'are'} sent when you sign in here again. Sign out?`,
                )
              ) {
                return
              }
              setOpen(false)
              void auth.signOut()
            }}
          >
            <Icon name="out" size={18} />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  )
}
