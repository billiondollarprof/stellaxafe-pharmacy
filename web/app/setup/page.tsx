/*
 * app/setup/page.tsx: opening a new place on the app.
 *
 * Why: Anthony, 2026-12-22 (request 357): "every venue will now have a code
 * that we are going to impute, a valid code. We generate it and then we
 * impute it." Whoever sets the place up "is an admin automatically". Three
 * parts, in order:
 *   1. The setup code, the person's name and their email.
 *   2. The 6 digit code sent to that email.
 *   3. What the place is, its name, its state and its phone number.
 * Then the ordinary first PIN, on the sign in page, and Home.
 *
 * A refresh in part 3 carries on. A refresh before that starts again with
 * the same setup code, which works for the same email for 24 hours.
 *
 * Never: say why a code was refused (wrong, used or cancelled look the
 * same). Never offer a kind of place that was not paid for.
 */
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AuthCard from '@/components/auth/AuthCard'
import CodeBoxes from '@/components/auth/CodeBoxes'
import AppLoading from '@/components/shell/AppLoading'
import SearchSelect from '@/components/options/SearchSelect'
import styles from '@/components/auth/Auth.module.css'
import { CODE_LENGTH } from '@/lib/auth/config'
import { CHECK_CANCELLED } from '@/lib/auth/robot-check'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { KINDS, type Kind } from '@/lib/setup/kinds'
import { codeLooksWhole, handInCode, STATES, tidyCode } from '@/lib/setup/setup'

export default function SetupPage() {
  const auth = useAuth()
  useRightPage(auth.status, '/setup/')
  if (auth.status === 'setting-up') return <ThePlace />
  if (auth.status === 'signed-out') return <TheCode />
  // Loading, or on the way to another page.
  return auth.status === 'loading' ? <div className={styles.page} /> : <AppLoading />
}

// ===== 1 and 2. The setup code, then the code sent to the email =====
function TheCode() {
  const auth = useAuth()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [emailCode, setEmailCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clean = email.trim().toLowerCase()
  const ready =
    codeLooksWhole(code) && name.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)

  async function carryOn() {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    // The setup code first: without it, no email code is ever sent.
    let problem = await handInCode(code, name.trim(), clean)
    if (!problem) problem = await auth.requestCode(clean)
    setBusy(false)
    if (problem === CHECK_CANCELLED) return
    if (problem) {
      setError(problem)
      return
    }
    setEmailCode('')
    setSent(true)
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

  if (sent) {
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
        <button
          className={`${styles.button} ${styles.quiet}`}
          onClick={() => {
            setError(null)
            setSent(false)
          }}
        >
          Back
        </button>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Set up your place" lead="Type the setup code StellaXafe gave you.">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          void carryOn()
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
        <label className={styles.label} htmlFor="setup-name">
          Your full name
        </label>
        <input
          id="setup-name"
          className={styles.input}
          autoComplete="name"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <label className={styles.label} htmlFor="setup-email">
          Your email
        </label>
        <input
          id="setup-email"
          className={styles.input}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <p className={styles.note}>You will be the admin, and you can invite the others.</p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          className={`${styles.button} ${styles.primary}`}
          disabled={!ready || busy}
        >
          {busy ? 'Checking…' : 'Carry on'}
        </button>
      </form>
      <Link href="/sign-in/" className={styles.smallLink}>
        Back to sign in
      </Link>
    </AuthCard>
  )
}

// ===== 3. What the place is =====
function ThePlace() {
  const auth = useAuth()
  const router = useRouter()
  const setup = auth.setup
  const open = setup?.open_kinds ?? []
  // Paid for one kind: only that one shows, already chosen.
  const offered = setup?.only_kind ? KINDS.filter((one) => one.key === setup.only_kind) : KINDS
  const [kind, setKind] = useState<Kind | null>(setup?.only_kind ?? null)
  const [name, setName] = useState('')
  const [state, setState] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const digits = phone.replace(/\D/g, '').replace(/^234/, '0')
  const phoneRight = digits === '' || /^0\d{10}$/.test(digits)

  async function openIt() {
    if (!kind || busy) return
    if (!phoneRight) {
      setError('A phone number has 11 digits and starts with 0.')
      return
    }
    setBusy(true)
    setError(null)
    const problem = await auth.openNewPlace({ kind, name, state, phone: digits })
    setBusy(false)
    if (problem) setError(problem)
  }

  async function leave() {
    await auth.leaveSetup()
    router.replace('/sign-in/')
  }

  return (
    <AuthCard
      title={`Welcome, ${setup?.name ?? ''}`}
      lead="Tell us about your place. What it is cannot be changed later."
    >
      <div className={styles.kinds} role="radiogroup" aria-label="What is your place?">
        {offered.map((one) => {
          const built = open.includes(one.key)
          return (
            <button
              key={one.key}
              type="button"
              role="radio"
              aria-checked={kind === one.key}
              className={`${styles.kind} ${kind === one.key ? styles.kindOn : ''}`}
              disabled={!built}
              onClick={() => setKind(one.key)}
            >
              <b>
                {one.label}
                {built ? null : <em>Soon</em>}
              </b>
              <small>{one.does}</small>
            </button>
          )
        })}
      </div>
      <label className={styles.label} htmlFor="place-name">
        Name of the place
      </label>
      <input
        id="place-name"
        className={styles.input}
        autoComplete="organization"
        maxLength={120}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <label className={styles.label} htmlFor="place-state">
        State
      </label>
      <SearchSelect
        id="place-state"
        value={state}
        options={STATES.map((one) => ({ value: one, label: one }))}
        onChange={setState}
        placeholder="Choose the state"
      />
      <label className={styles.label} htmlFor="place-phone">
        Phone number of the place
      </label>
      <input
        id="place-phone"
        className={styles.input}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        onChange={(event) => setPhone(event.target.value)}
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <button
        className={`${styles.button} ${styles.primary}`}
        disabled={!kind || name.trim().length < 2 || !state || busy}
        onClick={openIt}
      >
        {busy ? 'Opening…' : 'Open my place'}
      </button>
      <button className={`${styles.button} ${styles.quiet}`} onClick={leave}>
        Leave, and finish later
      </button>
    </AuthCard>
  )
}
