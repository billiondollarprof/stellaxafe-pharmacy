/*
 * lib/auth/session.tsx: who is using this device, and whether the screen is
 * locked. Every screen reads it; only this file changes it.
 *
 * Why: sign in has several steps (email code, first PIN, lock, switching
 * person at a shared desk). Keeping all of it in one place means the sign
 * in page, the lock page and the home page never disagree about the state.
 *
 * The states, in the order a person meets them:
 *   loading         working out who is here (a split second)
 *   not-configured  this build has no Supabase address (CI builds)
 *   signed-out      nobody is using the device: show the sign in page
 *   needs-pin       signed in with an email code, has no PIN yet (or is
 *                   choosing a new one after confirming it is them)
 *   confirm-email   the PIN is locked after 5 wrong tries, or they tapped
 *                   Forgot PIN: an email code proves it is them, then they
 *                   choose a new PIN (request 259, 2026-11-27)
 *   locked          signed in, but the PIN must be typed to carry on
 *   ready           signed in and unlocked
 *
 * Rules from Anthony (2026-10-28 and 29): lock after 15 minutes without use (10 minutes until 2026-10-31, 1 hour until 2026-11-08);
 * signed out of the device after 24 hours without use; 5 wrong PINs means
 * confirm it is you with an email code, then choose a new PIN. The PIN is
 * checked by the database, and only an email code from the last 15 minutes
 * lets a new PIN replace an old one (migration pin_reset_by_email_code).
 *
 * Never: keep patient data here, and never decide what a person may see
 * from this state. It only decides which screen to show. What a person may
 * read is decided by RLS in the database, whatever this file says.
 *
 * Since Admin (request 112, 2026-10-30): a code can be asked for by any
 * email, and the database refuses one with no waiting invitation. The
 * first sign in uses the invitation. The app also tells the database when
 * a person is using it, for the admin's activity log.
 */
'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { EXPIRE_AFTER_MS, LOCK_AFTER_MS, isConfigured } from './config'
import { CHECK_CANCELLED, robotPass } from './robot-check'
import { wipeDrafts } from '@/lib/drafts/drafts'
import { loadRights, type Rights } from './rights'
import { isNetworkFailure } from '@/lib/offline/outbox'
import {
  mySetup,
  openPlace,
  rememberedSetup,
  rememberSetup,
  type NewPlace,
  type OpenSetup,
} from '@/lib/setup/setup'
import { rememberEmail } from '@/lib/auth/known-emails'
import { checkPinHere, forgetPin, rememberPin } from './offline-pin'
import { noInternet, within } from '@/lib/offline/within'
import { dropKept } from '@/lib/stock/kept'
import { forgetAll } from '@/lib/cache/memory'
import { adoptSession, clientFor, dropClient, passHere, pendingClient } from './clients'
import { LINK_FAILED, usedLinkWords } from './links'
import {
  type DeviceAccount,
  getAccount,
  getActiveId,
  listAccounts,
  removeAccount,
  saveAccount,
  setActiveId,
  updateAccount,
} from './device-accounts'

// ===== 1. Shapes =====
export type AuthStatus =
  | 'loading'
  | 'not-configured'
  | 'signed-out'
  | 'setting-up'
  | 'needs-pin'
  | 'confirm-email'
  | 'locked'
  | 'ready'

export type StaffMember = {
  id: string
  full_name: string
  // owner, admin, pharmacist, sales or store_keeper.
  role: string
  // Admin access: the admin, or somebody whose own role comes first and who
  // has admin access too (request 357).
  can_admin: boolean
  place_id: number
  // The place this person works in, e.g. "Test Pharmacy", and what it is
  // (pharmacy, laboratory...), which decides the menu (request 357).
  place: { name: string; kind: string } | null
  // What they may do (rights.ts, request 387).
  rights?: Rights
}

export type UnlockResult = 'ok' | 'wrong' | 'locked-out' | 'needs-internet'

type AuthState = {
  status: AuthStatus
  account: DeviceAccount | null
  staff: StaffMember | null
  // A short line for the sign in page, e.g. why somebody was signed out.
  notice: string | null
  client: SupabaseClient | null
  requestCode: (email: string) => Promise<string | null>
  verifyCode: (email: string, code: string) => Promise<string | null>
  // Opening a new place (request 357): what the setup code allows, then the
  // place itself. Null when it worked, or the words to show.
  setup: OpenSetup | null
  openNewPlace: (place: NewPlace) => Promise<string | null>
  leaveSetup: () => Promise<void>
  setPin: (pin: string) => Promise<string | null>
  // Reads this person's staff row again (their room, their ticks), for
  // the refresh button and when the app comes back to the front.
  refreshStaff: () => Promise<void>
  unlock: (pin: string) => Promise<UnlockResult>
  // Forgot PIN on the lock screen: confirm with an email code, then a new PIN.
  forgotPin: () => void
  // Back from Forgot PIN to the PIN boxes (only when the PIN is not locked).
  cancelForgotPin: () => void
  // True while the PIN is locked after 5 wrong tries, so there is no going back.
  pinLocked: boolean
  lock: () => void
  switchTo: (id: string) => Promise<void>
  useAnotherAccount: () => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

// A weak signal: after this long the app carries on without an answer.
const SLOW_MS = 5000
const PIN_SLOW_MS = 8000

// ===== 2. Small database questions =====
// 'offline': the network failed, so nobody can say (request 224). null: the
// database answered, and this person is not active staff.
async function loadStaff(
  client: SupabaseClient,
  id: string,
): Promise<StaffMember | null | 'offline'> {
  const [{ data, error }, rights] = await Promise.all([
    client
      .from('staff')
      // The link is named, because past_staff links the two tables as well and
      // Supabase refuses to guess between them (found 2026-12-22).
      .select(
        'id, full_name, role, can_admin, place_id, place:places!staff_place_id_fkey(name, kind)',
      )
      .eq('id', id)
      .maybeSingle(),
    loadRights(client),
  ])
  if ((error && isNetworkFailure(error)) || rights === 'offline') return 'offline'
  return data ? { ...(data as unknown as StaffMember), rights } : null
}

// The PIN's state: 'none' (no PIN yet), 'set', or 'locked' (5 wrong tries).
type PinState = 'none' | 'set' | 'locked'
async function pinState(client: SupabaseClient): Promise<PinState | 'offline'> {
  const { data, error } = await client.rpc('my_pin_state')
  if (error && isNetworkFailure(error)) return 'offline'
  return data === 'set' || data === 'locked' ? data : 'none'
}

// What the person reads when the PIN locks (request 259).
const LOCKED_WORDS =
  'The PIN was wrong 5 times. Confirm it is you with a code sent to your email, then choose a new PIN.'

// Turn Supabase's sign in errors into words a person can act on.
function codeErrorMessage(code: string | undefined, fallback: string): string {
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    return 'Too many codes were asked for. Wait a minute, then try again.'
  }
  if (code === 'email_address_not_authorized') {
    return 'This email cannot get codes yet. Until the pharmacy email is connected, only the main address can sign in.'
  }
  // unexpected_failure (or a bare 500): the database refused an email with
  // no waiting invitation.
  if (
    code === 'otp_disabled' ||
    code === 'signup_disabled' ||
    code === 'user_not_found' ||
    code === 'unexpected_failure'
  ) {
    return 'We could not send a code to that email. Check it is the email your administrator invited.'
  }
  // The robot check (Cloudflare Turnstile) did not pass (request 284).
  if (code === 'captcha_failed') {
    return 'The security check did not pass. Try again.'
  }
  if (code === 'otp_expired') {
    return 'That code is wrong or has run out. Ask for a new code.'
  }
  return fallback
}

// ===== 3. The provider every screen sits inside =====
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [account, setAccount] = useState<DeviceAccount | null>(null)
  const [staff, setStaff] = useState<StaffMember | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [client, setClient] = useState<SupabaseClient | null>(null)
  // Forgot PIN was tapped: after the email code, choose a new PIN even
  // though one exists. Kept outside the screens, so a new screen keeps it.
  const resetAsked = useRef(false)
  const [pinLocked, setPinLocked] = useState(false)
  // The setup this person has open, and their id (request 357).
  const [setup, setSetup] = useState<OpenSetup | null>(null)
  const settingUp = useRef<string | null>(null)

  // ----- 3a. Sign one person out of this device only -----
  const signOutHere = useCallback(async (id: string, why: string | null) => {
    try {
      await clientFor(id).auth.signOut({ scope: 'local' })
    } catch {
      // Offline or already gone: still forget them on this device.
    }
    dropClient(id)
    // Entries not sent yet STAY on this device and are sent when this person
    // signs in here again, so nothing is lost.
    // Unsaved drafts go too (request 227j: "if they log out, it wipes").
    void wipeDrafts(id)
    // The PIN's mark and the store's list (request 389). Sales not sent stay.
    void forgetPin(id)
    void dropKept(id)
    // And what the screens kept in memory (request 145).
    forgetAll(id)
    removeAccount(id)
    setAccount(null)
    setStaff(null)
    setClient(null)
    setNotice(why)
    setStatus('signed-out')
  }, [])

  // ----- 3b. Make one remembered person the one using the device -----
  // `known`: the staff row when the caller has just read it (a fresh sign
  // in), so it is not asked for twice (request 188, 2026-11-16).
  // `fresh`: the person has just used an email code, so a locked or
  // forgotten PIN can be replaced now (request 259).
  const activate = useCallback(
    async (id: string, known?: StaffMember, fresh = false) => {
      const remembered = getAccount(id)
      const personClient = clientFor(id)
      // 'offline': their pass is on this device, but it needs the internet to
      // be made fresh. Nobody is signed out because of the network (389).
      const pass = await passHere(id)
      if (!remembered || pass === 'none') {
        await signOutHere(id, 'Please sign in again.')
        return
      }

      // The staff row and "has a PIN" are asked at the same time, not one
      // after the other: on a slow network each question costs a second.
      // Read here before: 5 seconds with no answer is the same as no network.
      const asking = Promise.all([known ?? loadStaff(personClient, id), pinState(personClient)])
      const answer =
        pass === 'offline'
          ? 'slow'
          : remembered.member && !known
            ? await within(asking, SLOW_MS)
            : await asking
      const [asked, pinAsked] = answer === 'slow' ? (['offline', 'offline'] as const) : answer
      // No network (request 224): carry on with what this device last read,
      // so nobody is signed out, and nothing is lost, because of the network.
      const member =
        asked === 'offline' ? ((remembered.member as StaffMember | undefined) ?? null) : asked
      const pin: PinState =
        pinAsked === 'offline' ? (remembered.hasPin === false ? 'none' : 'set') : pinAsked
      if (!member && asked === 'offline') {
        // Never read before on this device: nothing to work with yet.
        setNotice('No network. Connect once to open the app.')
        setStatus('signed-out')
        return
      }
      if (!member) {
        await signOutHere(id, 'This account is switched off. Ask your administrator.')
        return
      }

      setActiveId(id)
      setClient(personClient)
      setStaff(member)
      const idleTooLong = Date.now() - remembered.lastActive > LOCK_AFTER_MS
      const current = {
        ...remembered,
        name: member.full_name,
        role: member.role,
        member,
        hasPin: pin !== 'none',
      }
      saveAccount(current)
      setAccount(current)

      setPinLocked(pin === 'locked')
      if (pin === 'none') setStatus('needs-pin')
      // Locked or forgotten, and the email code has just been used: choose
      // a new PIN now.
      else if (fresh && (pin === 'locked' || resetAsked.current)) setStatus('needs-pin')
      // Locked: an email code first. Nobody is signed out, nothing is lost.
      else if (pin === 'locked') {
        setNotice(LOCKED_WORDS)
        setStatus('confirm-email')
      } else if (remembered.locked || idleTooLong) setStatus('locked')
      else setStatus('ready')
    },
    [signOutHere],
  )

  // ----- 3b2. Opening a new place (request 357) -----
  // Somebody signed in whose setup code opened no place yet. Asking for it the
  // first time redeems the code. Remembered on this device, so a refresh
  // carries on; on another phone they sign in with the same email.
  const startSetup = useCallback(async (id: string): Promise<boolean> => {
    const personClient = clientFor(id)
    const open = await mySetup(personClient)
    if (!open) return false
    settingUp.current = id
    rememberSetup(id)
    setClient(personClient)
    setSetup(open)
    setNotice(null)
    setStatus('setting-up')
    return true
  }, [])

  // ----- 3c. A fresh session from a code or a link -----
  const finishSignIn = useCallback(
    async (session: Session): Promise<string | null> => {
      const personClient = await adoptSession(session)
      // A first sign in after an invitation turns it into a staff account
      // (Admin, request 112). Anybody else: nothing changes.
      await personClient.rpc('accept_my_invite')
      const member = await loadStaff(personClient, session.user.id)
      if (member === 'offline') {
        await signOutHere(session.user.id, null)
        return 'No network. Check the connection and try again.'
      }
      if (!member) {
        if (await startSetup(session.user.id)) return null
        await signOutHere(session.user.id, null)
        return 'This email is not set up as staff. Ask your admin.'
      }
      // This computer remembers the email for next time (Anthony, 2026-11-12).
      rememberEmail(session.user.email ?? '')
      saveAccount({
        id: member.id,
        name: member.full_name,
        email: session.user.email ?? '',
        role: member.role,
        lastActive: Date.now(),
        locked: false,
      })
      setNotice(null)
      await activate(member.id, member, true)
      return null
    },
    [activate, signOutHere, startSetup],
  )

  // ----- 3d. On opening the app: tidy up, then pick up where we were -----
  useEffect(() => {
    async function start() {
      // The customer's screen belongs to nobody. As a second window of the till
      // it must not count as the seller being here, or lock them (request 389).
      if (window.location.pathname.startsWith('/screen')) {
        setStatus('signed-out')
        return
      }
      if (!isConfigured) {
        setStatus('not-configured')
        return
      }

      // Anybody unused for 24 hours is signed out of this device.
      for (const remembered of listAccounts()) {
        if (Date.now() - remembered.lastActive > EXPIRE_AFTER_MS) {
          await signOutHere(remembered.id, null)
        }
      }

      // Arriving from the sign in link in an email. A link that did not work
      // says why, never an empty sign in page (Anthony, 2026-12-29: "it keeps
      // asking me to enter my email").
      // Opened twice, the first time may have worked on this device: then carry
      // on below as after any refresh, and say it only if nobody is signed in.
      let linkProblem: string | null = null
      const arrived = window.location.hash
      if (arrived.includes('error=') || arrived.includes('access_token')) {
        let problem: string | null = usedLinkWords(arrived)
        if (!problem) {
          const { data } = await pendingClient().auth.getSession()
          problem = data.session ? await finishSignIn(data.session) : LINK_FAILED
        }
        window.history.replaceState(null, '', window.location.pathname)
        if (!problem) return
        linkProblem = problem
      }

      // A refresh in the middle of opening a place carries on with it.
      const half = rememberedSetup()
      if (half) {
        const { data } = await clientFor(half).auth.getSession()
        if (data.session && (await startSetup(half))) return
        rememberSetup(null)
        dropClient(half)
      }

      const activeId = getActiveId()
      if (activeId && getAccount(activeId)) await activate(activeId)
      else {
        if (linkProblem) setNotice(linkProblem)
        setStatus('signed-out')
      }
    }
    // Whatever goes wrong while starting (a slow or blocked network, an
    // error), the person reaches the sign in screen and never a screen that
    // stays on the logo for ever. Nothing is wiped here.
    start().catch(() => setStatus((now) => (now === 'loading' ? 'signed-out' : now)))
  }, [activate, finishSignIn, signOutHere, startSetup])

  // ----- 3e. Lock after 15 minutes without use (LOCK_AFTER_MS) -----
  const lastTouch = useRef(0)
  useEffect(() => {
    if (status !== 'ready' || !account) return
    const id = account.id

    function touched() {
      // Write at most every 15 seconds, not on every tap.
      if (Date.now() - lastTouch.current < 15000) return
      lastTouch.current = Date.now()
      updateAccount(id, { lastActive: Date.now() })
    }
    touched()

    function checkIdle() {
      const remembered = getAccount(id)
      if (remembered && Date.now() - remembered.lastActive > LOCK_AFTER_MS) {
        updateAccount(id, { locked: true })
        setStatus('locked')
      }
    }

    // A phone pauses the timer while the app is in the background, so the
    // lock is checked again the moment the app comes back to the front
    // (Anthony, 2026-11-08: "the instant lock should still be working").
    function cameBack() {
      if (document.visibilityState === 'visible') checkIdle()
    }

    window.addEventListener('pointerdown', touched)
    window.addEventListener('keydown', touched)
    document.addEventListener('visibilitychange', cameBack)
    const timer = window.setInterval(checkIdle, 15000)
    return () => {
      window.removeEventListener('pointerdown', touched)
      window.removeEventListener('keydown', touched)
      document.removeEventListener('visibilitychange', cameBack)
      window.clearInterval(timer)
    }
  }, [status, account])

  // ----- 3e2. Fresh staff details: on request, and on coming back -----
  // A change the admin makes (a new room, a new tick) shows without
  // closing the app (Anthony, 2026-11-08: "I gave myself a room, came back,
  // it is still saying the same thing").
  const refreshStaff = useCallback(async () => {
    if (!client || !account) return
    const member = await loadStaff(client, account.id)
    if (!member || member === 'offline') return
    setStaff(member)
    updateAccount(account.id, { member })
  }, [client, account])

  useEffect(() => {
    if (status !== 'ready') return
    function cameBack() {
      if (document.visibilityState === 'visible') void refreshStaff()
    }
    document.addEventListener('visibilitychange', cameBack)
    window.addEventListener('online', cameBack)
    return () => {
      document.removeEventListener('visibilitychange', cameBack)
      window.removeEventListener('online', cameBack)
    }
  }, [status, refreshStaff])

  // ----- 3f. Signed in and signed out times, for the activity log -----
  // While a person uses the app, it tells the database "seen" every 3
  // minutes. Locking, signing out or switching person ends the stretch.
  useEffect(() => {
    if (status !== 'ready' || !client) return
    // A Supabase request only goes out once .then() is called on it.
    const tell = (kind: string) => client.rpc('note_presence', { kind }).then(() => undefined)
    const seen = () => tell('seen')
    seen()
    const timer = window.setInterval(seen, 3 * 60 * 1000)
    return () => {
      window.clearInterval(timer)
      tell('end')
    }
  }, [status, client])

  // ===== 4. The actions screens can call =====
  const requestCode = useCallback(async (email: string) => {
    // The robot check (request 284). No site key in this build: no check.
    let captchaToken: string | undefined
    try {
      captchaToken = await robotPass()
    } catch (problem) {
      // Cancel on the check (request 301): nothing sent, nothing wrong.
      if (problem instanceof Error && problem.message === CHECK_CANCELLED) return CHECK_CANCELLED
      return 'The security check did not load. Check the internet and try again.'
    }
    const { error } = await pendingClient().auth.signInWithOtp({
      email,
      options: {
        captchaToken,
        // On, because an invited person has no sign in account yet. The
        // database refuses any email without a waiting invitation.
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/sign-in/`,
      },
    })
    if (!error) return null
    // The error code only, never the email, so the browser log holds no
    // personal details.
    console.warn(`Sign in code request refused: ${error.code ?? error.status}`)
    // The database refusing an email with no invitation comes back as a
    // bare 500 with no code.
    const code = error.code ?? (error.status === 500 ? 'unexpected_failure' : undefined)
    return codeErrorMessage(code, 'The code could not be sent. Try again.')
  }, [])

  const verifyCode = useCallback(
    async (email: string, code: string) => {
      const { data, error } = await pendingClient().auth.verifyOtp({
        email,
        token: code,
        type: 'email',
      })
      if (error || !data.session) {
        return codeErrorMessage(error?.code ?? 'otp_expired', 'That code did not work.')
      }
      return finishSignIn(data.session)
    },
    [finishSignIn],
  )

  const openNewPlace = useCallback(
    async (place: NewPlace) => {
      const id = settingUp.current
      if (!client || !id) return 'Please sign in again.'
      const problem = await openPlace(client, place)
      if (problem) return problem
      const { data } = await client.auth.getSession()
      // The place is open. From here it is an ordinary first sign in: the
      // staff row, then the PIN.
      rememberSetup(null)
      settingUp.current = null
      setSetup(null)
      if (!data.session) {
        await signOutHere(id, 'Your place is open. Sign in to carry on.')
        return null
      }
      return finishSignIn(data.session)
    },
    [client, finishSignIn, signOutHere],
  )

  const leaveSetup = useCallback(async () => {
    const id = settingUp.current
    rememberSetup(null)
    settingUp.current = null
    setSetup(null)
    if (id) await signOutHere(id, null)
  }, [signOutHere])

  const setPin = useCallback(
    async (pin: string) => {
      if (!client) return 'Please sign in again.'
      const { error } = await client.rpc('set_my_pin', { pin })
      if (error?.message === 'fresh_sign_in_needed') {
        // The email code is more than 15 minutes old: ask for a new one.
        setNotice('That took a while. Confirm it is you with a new code, then choose your PIN.')
        setStatus('confirm-email')
        return null
      }
      if (error) return 'The PIN could not be saved. Try again.'
      if (account) {
        updateAccount(account.id, { locked: false, lastActive: Date.now() })
        void rememberPin(account.id, pin)
      }
      resetAsked.current = false
      setPinLocked(false)
      setStatus('ready')
      return null
    },
    [client, account],
  )

  const unlock = useCallback(
    async (pin: string): Promise<UnlockResult> => {
      if (!client || !account) return 'wrong'
      const answer = noInternet()
        ? 'slow'
        : await within(client.rpc('check_my_pin', { pin }), PIN_SLOW_MS)
      // The database cannot be asked: this device checks it (request 389).
      if (answer === 'slow' || isNetworkFailure(answer.error)) {
        const here = await checkPinHere(account.id, pin)
        if (here !== 'ok') return here
        updateAccount(account.id, { locked: false, lastActive: Date.now() })
        setStatus('ready')
        return 'ok'
      }
      const { data, error } = answer
      if (error) return 'wrong'
      if (data === 'ok') {
        updateAccount(account.id, { locked: false, lastActive: Date.now() })
        void rememberPin(account.id, pin)
        setStatus('ready')
        return 'ok'
      }
      if (data === 'locked') {
        void forgetPin(account.id)
        // Not signed out any more (request 259): straight to the email code.
        setPinLocked(true)
        setNotice(LOCKED_WORDS)
        setStatus('confirm-email')
        return 'locked-out'
      }
      if (data === 'no_pin') {
        setStatus('needs-pin')
        return 'ok'
      }
      return 'wrong'
    },
    [client, account],
  )

  // Forgot PIN, from the lock screen (request 259).
  const forgotPin = useCallback(() => {
    resetAsked.current = true
    setNotice(null)
    setStatus('confirm-email')
  }, [])

  const cancelForgotPin = useCallback(() => {
    resetAsked.current = false
    setNotice(null)
    setStatus('locked')
  }, [])

  const lock = useCallback(() => {
    if (!account) return
    updateAccount(account.id, { locked: true })
    setStatus('locked')
  }, [account])

  const switchTo = useCallback(
    async (id: string) => {
      if (account) updateAccount(account.id, { locked: true })
      // Whoever steps up must type their own PIN first.
      updateAccount(id, { locked: true })
      setStatus('loading')
      await activate(id)
    },
    [account, activate],
  )

  const useAnotherAccount = useCallback(() => {
    if (account) updateAccount(account.id, { locked: true })
    setActiveId(null)
    setAccount(null)
    setStaff(null)
    setClient(null)
    setNotice(null)
    resetAsked.current = false
    setStatus('signed-out')
  }, [account])

  const signOut = useCallback(async () => {
    if (account) await signOutHere(account.id, null)
  }, [account, signOutHere])

  return (
    <AuthContext.Provider
      value={{
        status,
        account,
        staff,
        notice,
        client,
        requestCode,
        verifyCode,
        setup,
        openNewPlace,
        leaveSetup,
        setPin,
        refreshStaff,
        unlock,
        forgotPin,
        cancelForgotPin,
        pinLocked,
        lock,
        switchTo,
        useAnotherAccount,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
