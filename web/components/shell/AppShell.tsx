/*
 * components/shell/AppShell.tsx: the frame around every signed in screen.
 *
 * Why: the same frame as the Rhema app (docs/PLAN.md: "built the Rhema
 * way"): a top bar with the pharmacy's mark, the person's badge and the
 * menu button; Lock screen, the installation guide and Sign out sit behind
 * the menu. Under it, the page menu: a bar along the bottom on a phone, a
 * column down the left on a wider screen.
 *
 * The bar holds 5 buttons at most, chosen by the person's role; the rest
 * wait behind the menu button (request 375, buttons.ts).
 *
 * Never: show a customer's details in the frame itself. It is on every
 * screen.
 */
'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import MainMenu from './MainMenu'
import { barFor, menuFor } from './buttons'
import { newVersionWaiting, screenShown } from './AppFreshness'
import OutboxSender from '@/components/offline/OutboxSender'
import SalesWaiting from '@/components/offline/SalesWaiting'
import { hasMoved, noteMove, oneStepUp } from '@/lib/nav/back'
import { syncClock } from '@/lib/time/serverTime'
import { refreshHere } from '@/lib/live/changes'
import AgreementGate from '@/components/legal/AgreementGate'
import PersonBadge from '@/components/auth/PersonBadge'
import Logo from '@/components/brand/Logo'
import styles from './AppShell.module.css'
import { roleLabel } from '@/lib/auth/roles'
import { useAuth } from '@/lib/auth/session'
import { SCREENS_TO_FETCH } from './screens'

// ===== 1. The menu =====
// Which buttons each role gets is in buttons.ts (request 375).

// Home is lit only on Home; any other item is lit on its own pages too. Only
// one is lit: on Stock in it is Stock in, or Stock in a bar without Stock in.
function hereIn(path: string, bar: { href: string }[]): string | undefined {
  const lit = bar.filter(({ href }) => (href === '/' ? path === '/' : path.startsWith(href)))
  return lit.sort((a, b) => b.href.length - a.href.length)[0]?.href
}

// The screen before this one, to know when somebody has moved.
let lastSeenPath = ''

// ===== Every screen's code, fetched once while the app is idle =====
// The bottom menu's screens are fetched ahead by their links; these are the
// ones reached by buttons (request 224: "sometimes it appears as though the
// new page is loading"). Once per visit to the app.
// The list lives in screens.ts, where a test checks no screen is missed.
let screensFetched = false

// The last screen of the app shown in this window (read by /install/).
export const LAST_SCREEN = 'pharmacy-last-screen'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const auth = useAuth()
  const path = usePathname()
  // The refresh button (request 157, back on his word, 2026-11-09: "that
  // refresh spinning wheel at the top bar will be needed"): it turns for a
  // moment, then the app loads again.
  const [refreshing, setRefreshing] = useState(false)
  // It no longer reloads the app (Anthony, 2026-11-09: "as if nothing
  // happened... updates will appear"): every screen fetches again in the
  // background, and the person's own details too. The arrow turns once.
  // When a newer version of the app is live, Refresh reloads the app
  // itself, so a screen stuck on the old version opens again (request 227e).
  function refreshApp() {
    if (refreshing || !client) return
    setRefreshing(true)
    void newVersionWaiting().then((newer) => {
      if (newer) window.location.reload()
    })
    refreshHere(client)
    void auth.refreshStaff()
    window.setTimeout(() => setRefreshing(false), 700)
  }
  // The back button (request 171b): back to the previous screen of the
  // app; when this screen was opened first (a link, a refresh), one step up.
  const router = useRouter()
  // The right time, from the internet, once per visit (request 225).
  useEffect(() => {
    void syncClock()
  }, [])
  // Remember this screen, so the installation guide's "Back to the app"
  // returns exactly here (request 227f). Kept for this window only.
  useEffect(() => {
    // Tell the stuck screen check that this screen has drawn (227e).
    screenShown(path)
    try {
      sessionStorage.setItem(LAST_SCREEN, path + window.location.search)
    } catch {
      // No storage: the guide goes back to Home instead.
    }
  }, [path])
  useEffect(() => {
    if (screensFetched) return
    screensFetched = true
    const fetchAll = () => SCREENS_TO_FETCH.forEach((screen) => router.prefetch(screen))
    const idle = (window as Window & { requestIdleCallback?: (go: () => void) => number })
      .requestIdleCallback
    if (idle) idle(fetchAll)
    else window.setTimeout(fetchAll, 2000)
  }, [router])
  // Remembered outside the component, because each screen may mount the
  // shell again: a flag kept inside it forgot every move and always went
  // Home (Anthony, 2026-11-10: "it always takes me straight to the home").
  useEffect(() => {
    if (lastSeenPath && lastSeenPath !== path) noteMove()
    lastSeenPath = path
  }, [path])
  function goBack() {
    if (hasMoved()) router.back()
    else router.push(oneStepUp(path, window.location.search))
  }
  // A part that is not built yet says so for a moment, above the bar.
  const [soon, setSoon] = useState<string | null>(null)
  const soonTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(soonTimer.current), [])
  function sayingSoon(label: string) {
    setSoon(label)
    window.clearTimeout(soonTimer.current)
    soonTimer.current = window.setTimeout(() => setSoon(null), 3000)
  }
  const staff = auth.staff
  const client = auth.client
  if (!staff || !client) return null

  const roleWords = roleLabel(staff.role, staff.can_admin)

  const bar = barFor(staff)
  const lit = hereIn(path, bar)

  return (
    <>
      <div className={styles.app}>
        {/* ===== 2. Top bar ===== */}
        <header className={styles.top}>
          {/* On a desktop the logo sits above the menu down the left. */}
          <div className={styles.topBrand}>
            <Logo on="blue" size={34} className={styles.topLogo} />
          </div>
          {/* On a desktop this part lines up with the page below it. */}
          <div className={styles.topInner}>
            {/* Back, on every screen but Home (request 171b), on phones too
                (request 240i). */}
            {path !== '/' ? (
              <button
                type="button"
                className={`${styles.topButton} ${styles.backButton}`}
                onClick={goBack}
                aria-label="Back"
                title="Back"
              >
                <Icon name="back" size={18} />
              </button>
            ) : null}
            {/* A thin line keeps the hospital's logo apart from the person. */}
            <span className={styles.topDivider} aria-hidden="true" />
            <PersonBadge name={staff.full_name} />
            <div className={styles.who}>
              <b>{staff.full_name}</b>
              <small>{roleWords}</small>
            </div>
            {/* What is not in the bar, then Lock screen, the guide, the look
                and Sign out. */}
            <MainMenu buttonClass={styles.topButton} items={menuFor(staff)} />
          </div>
        </header>

        <div className={styles.body}>
          {/* ===== 3. Menu ===== */}
          <nav className={styles.nav} aria-label="Main menu">
            {bar.map((item) =>
              item.ready ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.navItem} ${lit === item.href ? styles.on : ''}`}
                  aria-current={lit === item.href ? 'page' : undefined}
                >
                  <Icon name={item.icon} size={22} />
                  {item.label}
                </Link>
              ) : (
                <button
                  key={item.href}
                  type="button"
                  className={styles.navItem}
                  onClick={() => sayingSoon(item.label)}
                >
                  <Icon name={item.icon} size={22} />
                  {item.label}
                </button>
              ),
            )}
            {soon ? (
              <p className={styles.soon} role="status">
                {soon} opens here soon.
              </p>
            ) : null}
            {/* Refresh, bottom of the menu on a computer, the only blue
                button there (Anthony, 2026-11-10). Not on a phone. */}
            <button
              type="button"
              className={`${styles.refreshSide} ${refreshing ? styles.turning : ''}`}
              onClick={refreshApp}
              aria-label="Refresh"
              title="Refresh"
            >
              <Icon name="refresh" size={18} />
              Refresh
            </button>
          </nav>

          {/* ===== 4. The screen itself ===== */}
          <main className={styles.main}>{children}</main>
        </div>

        {/* ===== 5. Sends what waited while the network was down ===== */}
        <OutboxSender client={client} staffId={staff.id} />
        <SalesWaiting staffId={staff.id} />

        {/* ===== 6. Agreeing to the Terms of Use and Privacy Policy, once per
            version of the words ===== */}
        <AgreementGate client={client} staffId={staff.id} onDone={() => undefined} />
      </div>
    </>
  )
}
