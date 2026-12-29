/*
 * app/setup/page.tsx: opening a new place on the app.
 *
 * Why: Anthony, 2026-12-22 (request 357): "you don't ask the code together
 * with the name and email, just only the code... after the code is
 * verified... the next place is now your email". Whoever sets the place up
 * "is an admin automatically". Four parts, in order:
 *   1. The setup code, alone.
 *   2. The email.
 *   3. The 6 digit code sent to that email. Now the setup code is redeemed.
 *      Until amaraMED has its own email sender, Supabase's email carries a link
 *      instead. It opens the sign in page, and the setup carries on there.
 *   4. What the place is, its name, state and phone, one small step at a
 *      time (components/setup/PlaceWizard.tsx).
 * Then the ordinary first PIN, on the sign in page, and Home.
 *
 * Leaving in part 4 loses nothing: the person signs in with the same email,
 * on this phone or another, and carries on. There is no time limit. Leaving
 * before part 4 starts again with the same setup code.
 *
 * Never: say why a code was refused (wrong, used or cancelled look the
 * same). Never offer a kind of place that was not paid for.
 */
'use client'

import { useState } from 'react'
import Link from 'next/link'
import AuthCard from '@/components/auth/AuthCard'
import CodeBoxes from '@/components/auth/CodeBoxes'
import AppLoading from '@/components/shell/AppLoading'
import PlaceWizard from '@/components/setup/PlaceWizard'
import styles from '@/components/auth/Auth.module.css'
import { CODE_LENGTH } from '@/lib/auth/config'
import { CHECK_CANCELLED } from '@/lib/auth/robot-check'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { checkCode, codeLooksWhole, handInCode, tidyCode } from '@/lib/setup/setup'

export default function SetupPage() {
  const auth = useAuth()
  useRightPage(auth.status, '/setup/')
  if (auth.status === 'setting-up') return <PlaceWizard />
  if (auth.status === 'signed-out') return <TheCode />
  // Loading, or on the way to another page.
  return auth.status === 'loading' ? <div className={styles.page} /> : <AppLoading />
}

// ===== 1, 2 and 3. The setup code, the email, the code sent to it =====
type Step = 'code' | 'email' | 'email-code'

function TheCode() {
  const auth = useAuth()
  const [step, setStep] = useState<Step>('code')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clean = email.trim().toLowerCase()
  const emailReady = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)

  function goTo(next: Step) {
    setError(null)
    setEmailCode('')
    setStep(next)
  }

  async function sendCode() {
    if (!codeLooksWhole(code) || busy) return
    setBusy(true)
    setError(null)
    const problem = await checkCode(code)
    setBusy(false)
    if (problem) setError(problem)
    else goTo('email')
  }

  async function sendEmail() {
    if (!emailReady || busy) return
    setBusy(true)
    setError(null)
    // The setup code with the email first: without it, no email code is sent.
    let problem = await handInCode(code, clean)
    if (!problem) problem = await auth.requestCode(clean)
    setBusy(false)
    if (problem === CHECK_CANCELLED) return
    if (problem) setError(problem)
    else goTo('email-code')
  }

  async function check(typed: string) {
    setBusy(true)
    setError(null)
    const problem = await auth.verifyCode(clean, typed)
    setBusy(false)
    if (problem) {
      setError(problem)
      setEmailCode('')
    }
  }

  if (step === 'email-code') {
    return (
      <AuthCard title="Enter your code" lead="">
        <p className={styles.lead}>
          We sent a {CODE_LENGTH} digit code to
          <br />
          <b>{clean}</b>
        </p>
        <CodeBoxes
          length={CODE_LENGTH}
          value={emailCode}
          onChange={setEmailCode}
          onComplete={check}
          label="Email code"
          autoFocus
        />
        {error ? <p className={styles.error}>{error}</p> : null}
        <button
          className={`${styles.button} ${styles.primary}`}
          disabled={emailCode.length !== CODE_LENGTH || busy}
          onClick={() => check(emailCode)}
        >
          {busy ? 'Checking…' : 'Carry on'}
        </button>
        <p className={styles.note}>
          If the email has a sign in link instead, open it on this device to carry on.
        </p>
        <button className={`${styles.button} ${styles.quiet}`} onClick={() => goTo('email')}>
          Back
        </button>
      </AuthCard>
    )
  }

  if (step === 'email') {
    return (
      <AuthCard
        title="Your email"
        lead="You will sign in with this email. We will send it a code now."
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
            void sendEmail()
          }}
        >
          <label className={styles.label} htmlFor="setup-email">
            Email
          </label>
          <input
            id="setup-email"
            className={styles.input}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            className={`${styles.button} ${styles.primary}`}
            disabled={!emailReady || busy}
          >
            {busy ? 'Sending…' : 'Send me a code'}
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.quiet}`}
            onClick={() => goTo('code')}
          >
            Back
          </button>
        </form>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Set up your place" lead="Type the setup code StellaXafe gave you.">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          void sendCode()
        }}
      >
        <label className={styles.label} htmlFor="setup-code">
          Setup code
        </label>
        <input
          id="setup-code"
          className={styles.input}
          placeholder="SX-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(tidyCode(event.target.value))}
        />
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          className={`${styles.button} ${styles.primary}`}
          disabled={!codeLooksWhole(code) || busy}
        >
          {busy ? 'Checking…' : 'Carry on'}
        </button>
      </form>
      <p className={styles.note}>Started already? Sign in with your email to finish.</p>
      <Link href="/sign-in/" className={styles.smallLink}>
        Go to sign in
      </Link>
    </AuthCard>
  )
}
