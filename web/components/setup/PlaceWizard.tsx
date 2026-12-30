/*
 * components/setup/PlaceWizard.tsx: opening the place, in four small steps on
 * a raised card.
 *
 * Why: Anthony, 2026-12-29 (request 357): "I don't like forms that look like
 * this. I want it to be like a floating wizard... let it be showing you one of
 * how many steps... Then you click next." One question at a time:
 *   1. What the place is.
 *   2. Its name, the name of the person opening it, and what they are there.
 *   3. Where it is: state, local government and street.
 *   4. Its phone number, with the checked email and the answers to look over.
 * Back keeps every answer. Nothing is sent before the last button.
 *
 * Never: offer a kind of place that was not paid for, or save an answer on
 * the device.
 */
'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AuthPage } from '@/components/auth/AuthCard'
import auths from '@/components/auth/Auth.module.css'
import Logo from '@/components/brand/Logo'
import Icon from '@/components/shell/Icon'
import AddressFields from '@/components/setup/AddressFields'
import { useAuth } from '@/lib/auth/session'
import { BRAND } from '@/lib/brand/brand'
import { hasPart, KINDS, type Kind } from '@/lib/setup/kinds'
import { addressWhole, NO_ADDRESS, openersFor, PHONE_WRONG, phoneDigits } from '@/lib/setup/setup'
import styles from './PlaceWizard.module.css'

// ===== 1. The steps, and the picture beside each kind of place =====
const STEPS = [
  { title: 'What are you opening?', lead: 'Pick one. It cannot be changed later.' },
  { title: 'What is it called?', lead: 'You can invite the others afterwards.' },
  { title: 'Where is it?', lead: 'Receipts will show this address.' },
  { title: 'How do people reach it?', lead: 'Add the business phone, then look it over.' },
]
const LAST = STEPS.length - 1

const ICONS: Record<Kind, string> = {
  pharmacy: 'cart',
  clinic_pharmacy: 'pill',
  laboratory: 'lab',
  clinic_laboratory: 'clip',
  hospital: 'heart',
}

export default function PlaceWizard() {
  const auth = useAuth()
  const router = useRouter()
  const setup = auth.setup
  const open = setup?.open_kinds ?? []
  // Paid for one kind: only that one shows, already chosen.
  const offered = setup?.only_kind ? KINDS.filter((one) => one.key === setup.only_kind) : KINDS

  // ===== 2. The answers, and where the person is =====
  const [step, setStep] = useState(0)
  const [goingBack, setGoingBack] = useState(false)
  const [kind, setKind] = useState<Kind | null>(setup?.only_kind ?? null)
  const [name, setName] = useState('')
  const [person, setPerson] = useState('')
  const [role, setRole] = useState<string | null>(null)
  const [address, setAddress] = useState(NO_ADDRESS)
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  // Selling and stock belong to a pharmacy; anywhere else they are the admin.
  const asksRole = hasPart(kind ?? undefined, 'medicines')
  const answered = [
    kind !== null,
    name.trim().length >= 2 && person.trim().length >= 2 && (!asksRole || role !== null),
    addressWhole(address),
    phone.trim() !== '',
  ][step]

  // The email they signed in with, already checked by its code.
  const client = auth.client
  useEffect(() => {
    let here = true
    client?.auth.getSession().then(({ data }) => {
      if (here) setEmail(data.session?.user.email ?? '')
    })
    return () => {
      here = false
    }
  }, [client])

  // ===== 3. Next, Back, and the last button =====
  function goTo(next: number) {
    setError(null)
    setGoingBack(next < step)
    setStep(next)
    // A screen reader reads the new question, and the page starts at its top.
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0 })
    })
  }

  async function openIt() {
    if (!kind) return
    const digits = phoneDigits(phone)
    if (!digits) {
      setError(PHONE_WRONG)
      return
    }
    setBusy(true)
    setError(null)
    const problem = await auth.openNewPlace({
      person,
      role: (asksRole && role) || 'admin',
      kind,
      name,
      phone: digits,
      ...address,
    })
    setBusy(false)
    if (problem) setError(problem)
  }

  function next(event: React.FormEvent) {
    event.preventDefault()
    if (!answered || busy) return
    if (step === LAST) void openIt()
    else goTo(step + 1)
  }

  async function leave() {
    await auth.leaveSetup()
    router.replace('/sign-in/')
  }

  // ===== 4. The card =====
  return (
    <AuthPage>
      <form className={styles.card} onSubmit={next} data-robot-cover>
        <header className={styles.top}>
          <Logo on="white" size={44} />
          <p className={styles.where}>
            <b>{BRAND.name}</b>
            <span>You and your place</span>
          </p>
          <p className={styles.count}>
            Step {step + 1} of {STEPS.length}
          </p>
        </header>
        <div className={styles.bars} aria-hidden="true">
          {STEPS.map((one, at) => (
            <i key={one.title} className={at <= step ? styles.barOn : undefined} />
          ))}
        </div>

        {/* The key makes each step slide in as a new one. */}
        <div key={step} className={`${styles.step} ${goingBack ? styles.back : ''}`}>
          <h2 ref={heading} tabIndex={-1}>
            {STEPS[step].title}
          </h2>
          <p className={styles.lead}>{STEPS[step].lead}</p>

          {step === 0 ? (
            <div className={styles.kinds} role="radiogroup" aria-label="What is your place?">
              {offered.map((one) => {
                const built = open.includes(one.key)
                return (
                  <button
                    key={one.key}
                    type="button"
                    role="radio"
                    aria-checked={kind === one.key}
                    className={styles.kind}
                    disabled={!built}
                    onClick={() => setKind(one.key)}
                  >
                    <span className={styles.tile} data-kind={one.key}>
                      <Icon name={ICONS[one.key]} size={22} />
                    </span>
                    <span className={styles.words}>
                      <b>{one.label}</b>
                      <small>{one.does}</small>
                    </span>
                    {built ? (
                      <span className={styles.tick} aria-hidden="true">
                        <Tick />
                      </span>
                    ) : (
                      <em className={styles.soon}>Soon</em>
                    )}
                  </button>
                )
              })}
            </div>
          ) : null}

          {step === 1 ? (
            <>
              <Field
                id="place-name"
                label="Name of the place"
                autoComplete="organization"
                value={name}
                onChange={setName}
              />
              <Field
                id="setup-name"
                label="Your full name"
                autoComplete="name"
                value={person}
                onChange={setPerson}
              />
              {asksRole ? (
                <div className={styles.kinds} role="radiogroup" aria-label="What are you there?">
                  <b className={styles.ask}>What are you there?</b>
                  {openersFor(kind).map(([key, words, does]) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={role === key}
                      className={styles.kind}
                      onClick={() => setRole(key)}
                    >
                      <span className={styles.words}>
                        <b>{words}</b>
                        <small>{does}</small>
                      </span>
                      <span className={styles.tick} aria-hidden="true">
                        <Tick />
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          {step === 2 ? (
            <AddressFields value={address} onChange={setAddress} fieldClass={styles.field} />
          ) : null}

          {step === LAST ? (
            <>
              <Field
                id="place-phone"
                label="Business phone number"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={setPhone}
              />
              <dl className={styles.answers}>
                {email ? (
                  <div>
                    <dt>Your email</dt>
                    <dd>
                      {email}
                      <span className={styles.checked}>
                        <Tick /> Checked
                      </span>
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>{KINDS.find((one) => one.key === kind)?.label}</dt>
                  <dd>{name.trim()}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>
                    {address.address.trim()}, {address.area}, {address.state}, {address.country}
                  </dd>
                </div>
                <div>
                  <dt>{openersFor(kind).find(([key]) => key === role)?.[1] ?? 'Admin'}</dt>
                  <dd>{person.trim()}</dd>
                </div>
              </dl>
            </>
          ) : null}
        </div>

        {error ? (
          <p className={auths.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.moves}>
          {step > 0 ? (
            <button
              type="button"
              className={auths.button}
              disabled={busy}
              onClick={() => goTo(step - 1)}
            >
              Back
            </button>
          ) : null}
          <button
            type="submit"
            className={`${auths.button} ${auths.primary}`}
            disabled={!answered || busy}
          >
            {step < LAST ? 'Next' : busy ? 'Opening…' : 'Open my place'}
          </button>
        </div>
        <button type="button" className={styles.leave} disabled={busy} onClick={leave}>
          Leave, and finish later
        </button>
      </form>
    </AuthPage>
  )
}

// ===== 5. The small pieces =====
function Field({
  id,
  label,
  value,
  onChange,
  ...rest
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  autoComplete: string
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        maxLength={120}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
    </div>
  )
}

function Tick() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="m5 13 4 4L19 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
