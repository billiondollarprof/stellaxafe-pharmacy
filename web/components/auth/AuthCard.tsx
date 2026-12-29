/*
 * components/auth/AuthCard.tsx: the white card over the photos, with the
 * logo, a title and one line, shared by sign in and setup.
 *
 * Why: opening a new place (request 357) looks the same as signing in, so
 * both use one card. The page round it (AuthPage) is also used on its own by
 * the setup wizard (components/setup/PlaceWizard.tsx), which has its own card.
 *
 * Never: put anything on it that belongs to one place or one person.
 */
import Link from 'next/link'
import Logo from '@/components/brand/Logo'
import SignInPhotos from '@/components/auth/SignInPhotos'
import styles from '@/components/auth/Auth.module.css'
import { BRAND } from '@/lib/brand/brand'

// ===== 1. The page round the card =====
// The background is the photo slideshow under a blue wash (request 110).
export function AuthPage({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <SignInPhotos />
      {children}
      {/* Request 156 (2026-11-08): the two documents, open without signing
          in. Top left on a phone, bottom left on a computer, so the
          developer line keeps the bottom middle. */}
      <nav className={styles.legalLinks} aria-label="Privacy and terms">
        <Link href="/privacy/">Privacy Policy</Link>
        <Link href="/terms/">Terms of Use</Link>
      </nav>
      <p className={styles.credit}>Developed by StellaXafe Technologies Limited</p>
    </main>
  )
}

// ===== 2. The card itself =====
export default function AuthCard({
  title,
  lead,
  children,
}: {
  title: string
  lead: string
  children: React.ReactNode
}) {
  return (
    <AuthPage>
      {/* data-robot-cover: the "One quick check" card covers this box
          (request 301, lib/auth/robot-check.ts). */}
      <section className={`${styles.card} ${styles.overPhotos}`} data-robot-cover>
        <Logo size={72} className={styles.logo} />
        {/* A pitched hospital's mark is only its letters, so its name shows
            under them (Anthony, 2026-11-24: "something is off"). Rhema's
            logo already carries the name. */}
        {BRAND.initials ? <p className={styles.brandName}>{BRAND.name}</p> : null}
        <h2>{title}</h2>
        {lead ? <p className={styles.lead}>{lead}</p> : null}
        {children}
      </section>
    </AuthPage>
  )
}
