/*
 * app/sign-in/page.tsx: the sign in page.
 *
 * Why: the RHEMA demo's sign in, made real. Four parts, in the order a
 * person meets them:
 *   1. Choose account   people already signed in on this device tap their
 *                       name, then type their PIN on the lock page.
 *   2. Email            a new person (or a new device) types their work
 *                       email, and a code is sent to it.
 *   3. Code             they type the 6 digit code from the email.
 *   4. First PIN        the first time, they choose a 4 digit PIN.
 *   5. Confirm it is you the PIN is locked after 5 wrong tries, or they
 *                       tapped Forgot PIN: a code to their email, then a
 *                       new PIN, typed twice (request 259, 2026-11-27).
 *
 * An invitation link opens step 2 with the email already typed in. Typing
 * the email by hand works the same, as long as it was invited.
 *
 * Until the hospital's own email sender is connected (planned for
 * 6 November), Supabase's email carries a sign in link instead of a code.
 * Opening that link on this device signs the person in too.
 *
 * Never: say whether an email belongs to staff before a code is used, beyond
 * the plain "could not send" message. Never show a code or PIN after it is
 * typed. Never skip the PIN step: the PIN is what names the person at a
 * shared desk.
 */
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import CodeBoxes from '@/components/auth/CodeBoxes'
import AppLoading from '@/components/shell/AppLoading'
import EmailPicker from '@/components/auth/EmailPicker'
import PersonBadge from '@/components/auth/PersonBadge'
import Logo from '@/components/brand/Logo'
import SignInPhotos from '@/components/auth/SignInPhotos'
import styles from '@/components/auth/Auth.module.css'
import { CODE_LENGTH, PIN_LENGTH } from '@/lib/auth/config'
import { listAccounts, type DeviceAccount } from '@/lib/auth/device-accounts'
import { forgetEmail, knownEmails } from '@/lib/auth/known-emails'
import { CHECK_CANCELLED } from '@/lib/auth/robot-check'
import { roleLabel } from '@/lib/auth/roles'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { LEGAL_VERSION } from '@/components/legal/PrivacyText'
import { BRAND } from '@/lib/brand/brand'

type Step = 'choose' | 'email' | 'code'

// The invitation link carries the email after a # (sign-in/#email=...), so
// the person arrives with it already typed in (Anthony, 2026-10-30).
function emailFromLink(): string {
  if (typeof window === 'undefined') return ''
  const match = window.location.hash.match(/(?:^#|&)email=([^&]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

export default function SignInPage() {
  const auth = useAuth()
  useRightPage(auth.status, '/sign-in/')

  const [linkEmail] = useState(emailFromLink)
  // The emails that have signed in on this device: the newest fills the box,
  // and with more than one a drop down lists them all (2026-11-12).
  const [remembered, setRemembered] = useState<string[]>(knownEmails)
  const [chosenStep, setStep] = useState<Step>(linkEmail ? 'email' : 'choose')
  const [email, setEmail] = useState(() => linkEmail || knownEmails()[0] || '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Home is fetched while the person types, so it opens at once after.
  const router = useRouter()
  useEffect(() => {
    router.prefetch('/')
  }, [router])

  // Take the email out of the address once it is in the box, so it does
  // not stay in the browser's history. If the link is opened while this
  // page is already open in the same tab, only the # changes, so listen
  // for that too.
  useEffect(() => {
    const forget = () => window.history.replaceState(null, '', window.location.pathname)
    if (linkEmail) forget()
    function linkOpened() {
      const found = emailFromLink()
      if (!found) return
      setEmail(found)
      setStep('email')
      forget()
    }
    window.addEventListener('hashchange', linkOpened)
    return () => window.removeEventListener('hashchange', linkOpened)
  }, [linkEmail])

  if (auth.status === 'loading') return <div className={styles.page} />
  // Signed in: the opening screen while Home opens, never the email form
  // again (Anthony, 2026-11-16, request 188).
  if (auth.status === 'ready') return <AppLoading />

  // The people remembered on this device. Read here, in the browser, once
  // the sign in state is known. With nobody remembered, start at the email.
  const people: DeviceAccount[] = listAccounts()
  const step: Step = chosenStep === 'choose' && people.length === 0 ? 'email' : chosenStep

  if (auth.status === 'not-configured') {
    return (
      <Shell title="Sign in" lead="Sign in is not set up on this copy of the app.">
        <p className={styles.note}>Open the testing or live address instead.</p>
      </Shell>
    )
  }

  // ===== 4. First PIN =====
  if (auth.status === 'needs-pin') return <ChoosePin />

  // ===== 5. Confirm it is you, then a new PIN =====
  if (auth.status === 'confirm-email') return <ConfirmItIsYou />

  // ===== 1. Choose account =====
  if (step === 'choose') {
    return (
      <Shell title="Sign in" lead="Tap your name, then type your PIN.">
        {auth.notice ? <p className={styles.error}>{auth.notice}</p> : null}
        <div className={styles.people}>
          {people.map((person) => (
            <button
              key={person.id}
              className={styles.person}
              onClick={() => auth.switchTo(person.id)}
            >
              <PersonBadge name={person.name} />
              <span>
                <b>{person.name}</b>
                <small>{roleLabel(person.role)}</small>
              </span>
            </button>
          ))}
        </div>
        <button className={styles.button} onClick={() => setStep('email')}>
          Sign in with a different account
        </button>
      </Shell>
    )
  }

  // ===== 2. Email =====
  async function sendCode() {
    setBusy(true)
    setError(null)
    const problem = await auth.requestCode(email.trim().toLowerCase())
    setBusy(false)
    // Cancel on the check: back to the email, nothing said (request 301).
    if (problem === CHECK_CANCELLED) return
    if (problem) setError(problem)
    else {
      setCode('')
      setStep('code')
    }
  }

  if (step === 'email') {
    const looksRight = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
    return (
      <Shell title="Sign in" lead="Use the account your administrator created for you.">
        {auth.notice ? <p className={styles.error}>{auth.notice}</p> : null}
        <label className={styles.label} htmlFor="email">
          Work email
        </label>
        <EmailPicker
          id="email"
          value={email}
          onChange={setEmail}
          onEnter={() => looksRight && !busy && sendCode()}
          emails={remembered}
          onForget={(gone) => {
            forgetEmail(gone)
            setRemembered(knownEmails())
          }}
        />
        {error ? <p className={styles.error}>{error}</p> : null}
        <button
          className={`${styles.button} ${styles.primary}`}
          disabled={!looksRight || busy}
          onClick={sendCode}
        >
          {busy ? 'Sending…' : 'Send me a code'}
        </button>
        {people.length > 0 ? (
          <button className={`${styles.button} ${styles.quiet}`} onClick={() => setStep('choose')}>
            Back to the list of names
          </button>
        ) : null}
      </Shell>
    )
  }

  // ===== 3. Code =====
  async function checkCode(typed: string) {
    setBusy(true)
    setError(null)
    const problem = await auth.verifyCode(email.trim().toLowerCase(), typed)
    setBusy(false)
    if (problem) {
      setError(problem)
      setCode('')
    }
  }

  return (
    <Shell title="Enter your code" lead="">
      <p className={styles.lead}>
        We sent a {CODE_LENGTH} digit code to
        <br />
        <b>{email.trim()}</b>
      </p>
      <CodeBoxes
        length={CODE_LENGTH}
        value={code}
        onChange={setCode}
        onComplete={checkCode}
        label="Email code"
        autoFocus
      />
      {error ? <p className={styles.error}>{error}</p> : null}
      <button
        className={`${styles.button} ${styles.primary}`}
        disabled={code.length !== CODE_LENGTH || busy}
        onClick={() => checkCode(code)}
      >
        {busy ? 'Checking…' : 'Sign in'}
      </button>
      <p className={styles.note}>
        If the email has a sign in link instead, open it on this device.
      </p>
      <button className={`${styles.button} ${styles.quiet}`} onClick={() => setStep('email')}>
        Use a different email
      </button>
    </Shell>
  )
}

// ===== 4. First PIN: choose it, then type it again =====
// The first time, the person also ticks that they agree to the Terms of
// Use and the Privacy Policy (request 156, 2026-11-08). The tick is saved
// in the database (agree_to_terms) before the PIN, with the version of the
// words. Somebody who already agreed to these words (for example after 5
// wrong PINs) is not asked again.
type Agreement = 'checking' | 'needed' | 'done'

function ChoosePin() {
  const auth = useAuth()
  const [first, setFirst] = useState('')
  const [again, setAgain] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [agreement, setAgreement] = useState<Agreement>('checking')
  const [ticked, setTicked] = useState(false)

  // Has this person already agreed to these words?
  const client = auth.client
  const personId = auth.account?.id
  useEffect(() => {
    if (!client || !personId) return
    let stillHere = true
    client
      .from('staff')
      .select('terms_version')
      .eq('id', personId)
      .maybeSingle()
      .then(({ data }) => {
        if (!stillHere) return
        setAgreement(data?.terms_version === LEGAL_VERSION ? 'done' : 'needed')
      })
    return () => {
      stillHere = false
    }
  }, [client, personId])
  const mustTick = agreement !== 'done'

  // The first 4 digits are in: carry on, unless the box still needs a tick.
  function firstDone() {
    if (mustTick && !ticked) {
      setError('Tick the box below to agree, then carry on.')
      return
    }
    setError(null)
    setConfirming(true)
  }

  function tick(on: boolean) {
    setTicked(on)
    if (on && first.length === PIN_LENGTH && !confirming) {
      setError(null)
      setConfirming(true)
    }
  }

  async function save(repeated: string) {
    if (repeated !== first) {
      setError('The two PINs were different. Choose your PIN again.')
      setFirst('')
      setAgain('')
      setConfirming(false)
      return
    }
    if (mustTick) {
      const { data, error: failed } = (await auth.client?.rpc('agree_to_terms', {
        terms: LEGAL_VERSION,
      })) ?? { data: null, error: true }
      if (failed || data !== true) {
        setError('Your agreement could not be saved. Check the internet and try again.')
        setAgain('')
        return
      }
      setAgreement('done')
    }
    const problem = await auth.setPin(repeated)
    if (problem) setError(problem)
  }

  return (
    <Shell
      title={confirming ? 'Type it again' : 'Choose your PIN'}
      lead={
        confirming
          ? 'Type the same 4 digits once more.'
          : 'You will use these 4 digits to unlock the screen and to switch to your name at a shared desk.'
      }
    >
      {confirming ? (
        <CodeBoxes
          key="again"
          length={PIN_LENGTH}
          value={again}
          onChange={setAgain}
          onComplete={save}
          secret
          label="Type your PIN again"
          autoFocus
        />
      ) : (
        <CodeBoxes
          key="first"
          length={PIN_LENGTH}
          value={first}
          onChange={setFirst}
          onComplete={firstDone}
          secret
          label="Choose your PIN"
          autoFocus
        />
      )}
      {error ? <p className={styles.error}>{error}</p> : null}
      <p className={styles.note}>
        Do not share your PIN. Everything done under it carries your name.
      </p>
      {mustTick && !confirming ? (
        <label className={styles.agree}>
          <input
            type="checkbox"
            checked={ticked}
            disabled={agreement === 'checking'}
            onChange={(event) => tick(event.target.checked)}
          />
          <span>
            I have read the{' '}
            <a href="/terms/" target="_blank" rel="noopener">
              Terms of Use
            </a>{' '}
            and the{' '}
            <a href="/privacy/" target="_blank" rel="noopener">
              Privacy Policy
            </a>
            . I will keep the pharmacy&apos;s information confidential and use it only for my work.
          </span>
        </label>
      ) : null}
    </Shell>
  )
}

// ===== 5. Confirm it is you: an email code, then a new PIN =====
// The email the person was invited with is already in the box (this device
// knows it), and only that email is accepted here, so the code always goes
// to the inbox of the person whose PIN it is. After the code, the app
// opens "Choose your PIN" (the session does that, lib/auth/session.tsx).
function ConfirmItIsYou() {
  const auth = useAuth()
  const theirs = (auth.account?.email ?? '').trim().toLowerCase()
  const [email, setEmail] = useState(auth.account?.email ?? '')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = auth.account?.name ?? ''

  async function sendCode() {
    const typed = email.trim().toLowerCase()
    if (theirs && typed !== theirs) {
      setError(`That is not the email ${name} was invited with.`)
      return
    }
    setBusy(true)
    setError(null)
    const problem = await auth.requestCode(typed)
    setBusy(false)
    // Cancel on the check: back to the email, nothing said (request 301).
    if (problem === CHECK_CANCELLED) return
    if (problem) setError(problem)
    else {
      setCode('')
      setSent(true)
    }
  }

  async function checkCode(typed: string) {
    setBusy(true)
    setError(null)
    const problem = await auth.verifyCode(email.trim().toLowerCase(), typed)
    setBusy(false)
    if (problem) {
      setError(problem)
      setCode('')
    }
  }

  // Back: to the PIN boxes when the PIN still works (Forgot PIN), or to
  // the list of names when it is locked.
  const back = auth.pinLocked ? (
    <button className={`${styles.button} ${styles.quiet}`} onClick={auth.useAnotherAccount}>
      Sign in as someone else
    </button>
  ) : (
    <button className={`${styles.button} ${styles.quiet}`} onClick={auth.cancelForgotPin}>
      Back to the PIN
    </button>
  )

  if (sent) {
    return (
      <Shell title="Enter your code" lead="">
        <p className={styles.lead}>
          We sent a {CODE_LENGTH} digit code to
          <br />
          <b>{email.trim()}</b>
        </p>
        <CodeBoxes
          length={CODE_LENGTH}
          value={code}
          onChange={setCode}
          onComplete={checkCode}
          label="Email code"
          autoFocus
        />
        {error ? <p className={styles.error}>{error}</p> : null}
        <button
          className={`${styles.button} ${styles.primary}`}
          disabled={code.length !== CODE_LENGTH || busy}
          onClick={() => checkCode(code)}
        >
          {busy ? 'Checking…' : 'Carry on'}
        </button>
        <button className={`${styles.button} ${styles.quiet}`} onClick={() => setSent(false)}>
          Send the code again
        </button>
        {back}
      </Shell>
    )
  }

  const looksRight = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
  return (
    <Shell
      title="Confirm it is you"
      lead={`We will send a code to the email ${name || 'you'} ${name ? 'was' : 'were'} invited with. Then you choose a new PIN.`}
    >
      {auth.notice ? <p className={styles.error}>{auth.notice}</p> : null}
      <label className={styles.label} htmlFor="confirm-email">
        Work email
      </label>
      <input
        id="confirm-email"
        className={styles.input}
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && looksRight && !busy) void sendCode()
        }}
      />
      {error ? <p className={styles.error}>{error}</p> : null}
      <button
        className={`${styles.button} ${styles.primary}`}
        disabled={!looksRight || busy}
        onClick={sendCode}
      >
        {busy ? 'Sending…' : 'Send me a code'}
      </button>
      {back}
    </Shell>
  )
}

// ===== The card and its background, shared by every step =====
// The background is the photo slideshow under a blue wash (request 110).
function Shell({
  title,
  lead,
  children,
}: {
  title: string
  lead: string
  children: React.ReactNode
}) {
  return (
    <main className={styles.page}>
      <SignInPhotos />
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
