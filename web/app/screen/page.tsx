/*
 * app/screen/page.tsx: the customer's screen. It stands on the counter and
 * shows the sale while the seller types it, with the total.
 *
 * Why: request 374 (Anthony, 2026-12-29): its own address, showing the sale "at
 * the same time it is typed", cleared after payment. Nobody signs in on it.
 *
 *   1. Not connected: its 6 letters and numbers, to type on Sell.
 *   2. No sale: the place's name and a welcome.
 *   3. A sale: each line and the total. The newest line is always in view.
 *   4. Paid: thank you, for 10 seconds, or until the next customer.
 *
 * Opened by the till as a second window of the same computer (?beside=1, request
 * 389), it asks for no code and uses no internet: the till talks to it inside the
 * browser. A click anywhere fills the screen.
 *
 * Never: put a button here, or show who is selling, the stock or an old sale. A
 * customer is looking at it.
 */
'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import styles from './screen.module.css'
import Logo from '@/components/brand/Logo'
import CanvasColour from '@/components/shell/CanvasColour'
import { isConfigured, SUPABASE_KEY, SUPABASE_URL } from '@/lib/auth/config'
import { codeOf, freshKey, keptKey } from '@/lib/screen/key'
import { FORGET_MS, listenBeside } from '@/lib/screen/beside'
import { listen, lookAtScreen, type Seen, type Showing } from '@/lib/screen/showing'
import { naira } from '@/lib/sell/prices'

// The signal makes it quick. These are for a signal that never came.
const LOOK_CONNECTED_MS = 15_000
const LOOK_WAITING_MS = 5_000
const THANKS_MS = 10_000

// Its own connection, with nobody signed in, made once.
let made: SupabaseClient | null = null
const screenClient = () =>
  (made ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'customer-screen' },
  }))

export default function CustomerScreen() {
  const [key, setKey] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [seen, setSeen] = useState<Seen | null>(null)
  const [ready, setReady] = useState(false)
  const [offline, setOffline] = useState(false)
  const [beside, setBeside] = useState(false)
  const connected = seen !== null

  // ===== 1. A second window of the till, or a screen with its own key =====
  useEffect(() => {
    const mine = new URLSearchParams(window.location.search).has('beside')
    const timer = window.setTimeout(() => (mine ? setBeside(true) : setKey(keptKey())), 0)
    return () => window.clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (!beside) return
    let forget: number | undefined
    const stop = listenBeside((now) => {
      setSeen(now)
      window.clearTimeout(forget)
      forget = window.setTimeout(() => setSeen({ ...now, showing: null }), FORGET_MS)
    })
    return () => {
      stop()
      window.clearTimeout(forget)
    }
  }, [beside])
  useEffect(() => {
    if (key) void codeOf(key).then(setCode)
  }, [key])

  // ===== 2. Look when the till says so, and now and then =====
  useEffect(() => {
    if (!key || !code || !isConfigured) return
    const client = screenClient()
    let current = true
    let asked = 0
    const look = async () => {
      const mine = ++asked
      const answer = await lookAtScreen(client, key)
      // An older answer never replaces a newer one.
      if (!current || mine !== asked) return
      setOffline(answer === 'failed')
      if (answer === 'failed') return
      setReady(true)
      setSeen(answer)
      // It was disconnected: a new key, so a new code.
      if (answer === null && connected) setKey(freshKey())
    }
    const first = window.setTimeout(look, 0)
    const timer = window.setInterval(look, connected ? LOOK_CONNECTED_MS : LOOK_WAITING_MS)
    const stop = listen(client, code, () => void look())
    const back = () => document.visibilityState === 'visible' && void look()
    document.addEventListener('visibilitychange', back)
    window.addEventListener('online', back)
    return () => {
      current = false
      window.clearTimeout(first)
      window.clearInterval(timer)
      stop()
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('online', back)
    }
  }, [key, code, connected])

  // ===== 3. The screen stays on =====
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    let current = true
    const stay = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      try {
        const got = await navigator.wakeLock.request('screen')
        if (current) lock = got
        else void got.release()
      } catch {
        // The device decides (a low battery): it may go dark.
      }
    }
    void stay()
    document.addEventListener('visibilitychange', stay)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', stay)
      void lock?.release().catch(() => undefined)
    }
  }, [])

  // ===== 4. What the customer sees =====
  const showing = seen?.showing ?? null
  return (
    <main
      className={styles.page}
      onClick={() => {
        // Only the till's own second window. A refusal changes nothing.
        if (beside && !document.fullscreenElement)
          void document.documentElement.requestFullscreen?.().catch(() => undefined)
      }}
    >
      <CanvasColour colour="#0a2a5e" />
      {connected ? (
        <Connected key={JSON.stringify(showing)} place={seen.place ?? ''} showing={showing} />
      ) : (
        <div className={styles.middle}>
          <Logo on="blue" size={88} />
          <h1>Customer’s screen</h1>
          {beside ? (
            <p>Open Sell on the other screen.</p>
          ) : ready || offline ? (
            <>
              <p>In the app, open Sell, tap Customer’s screen, and type this:</p>
              <b className={styles.code} data-testid="screen-code">
                {code}
              </b>
            </>
          ) : (
            <p>Opening…</p>
          )}
        </div>
      )}
      {offline ? (
        <p className={styles.offline} role="status">
          No internet. Trying again…
        </p>
      ) : null}
    </main>
  )
}

// One thing shown. It starts again each time that changes.
function Connected({ place, showing }: { place: string; showing: Showing | null }) {
  const [thanked, setThanked] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  const paid = showing?.state === 'paid'
  useEffect(() => {
    if (!paid) return
    const timer = window.setTimeout(() => setThanked(true), THANKS_MS)
    return () => window.clearTimeout(timer)
  }, [paid])
  // The newest line is at the bottom, and in view.
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [])

  if (paid && !thanked)
    return (
      <div className={styles.middle}>
        <span className={styles.tick} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h1>Paid. Thank you</h1>
        {/* Nothing to pay: a medicine changed for another (request 390). */}
        {showing.total > 0 ? <b className={styles.paid}>{naira(showing.total)}</b> : null}
        <p>{place}</p>
      </div>
    )
  if (!showing || paid || !showing.lines?.length)
    return (
      <div className={styles.middle}>
        <Logo on="blue" size={120} />
        <h1>Welcome to {place}</h1>
      </div>
    )
  return (
    <div className={styles.sale}>
      <header>
        <Logo on="blue" size={36} />
        <b>{place}</b>
      </header>
      <ul ref={list} className={styles.lines}>
        {showing.lines.map((line) => (
          <li key={line.key}>
            <span>
              <b>{line.name}</b>
              <small>{line.what}</small>
            </span>
            <b>{naira(line.amount)}</b>
          </li>
        ))}
      </ul>
      <p className={styles.total}>
        <span>{showing.total < 0 ? 'You get back' : 'Total'}</span>
        <b>{naira(Math.abs(showing.total))}</b>
      </p>
    </div>
  )
}
