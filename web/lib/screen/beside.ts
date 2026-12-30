/*
 * lib/screen/beside.ts: the customer's screen on the same computer: a second
 * window of the app, on a screen joined by a cable.
 *
 * Why: request 389 (Anthony, 2026-12-30): "it's showing as the person is
 * typing... so it's not something that has to do with network connection." The
 * two windows talk inside the browser, so it is instant and needs no internet.
 *
 * Never: send this through the database, or put more in it than the customer
 * may see (lib/screen/showing.ts).
 */
import type { Seen, Showing } from './showing'
import { useEffect, useRef } from 'react'

const CHANNEL = 'amaramed-customer-window'
export const BESIDE_ADDRESS = '/screen/?beside=1'
// The till may be closed with a sale on the screen: it goes after this long.
export const FORGET_MS = 15 * 60_000

type Words = { ask: true } | { place: string; showing: Showing | null }

// ===== 1. The customer's window: asks what is there now, then listens =====
export function listenBeside(show: (seen: Seen) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = (event: MessageEvent<Words>) => {
    if ('place' in event.data)
      show({ number: 0, place: event.data.place, showing: event.data.showing })
  }
  channel.postMessage({ ask: true } satisfies Words)
  return () => channel.close()
}

// ===== 2. The till: tells it each change, and answers when it asks =====
// Undefined: the sale is not known yet, so the window keeps what it has.
export function useShowBeside(place: string, showing: Showing | null | undefined) {
  const words = showing === undefined ? undefined : JSON.stringify(showing)
  const now = useRef<string | undefined>(undefined)
  const channel = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const opened = new BroadcastChannel(CHANNEL)
    const tell = () => {
      if (now.current !== undefined)
        opened.postMessage({ place, showing: JSON.parse(now.current) } satisfies Words)
    }
    opened.onmessage = (event: MessageEvent<Words>) => 'ask' in event.data && tell()
    channel.current = opened
    tell()
    return () => {
      channel.current = null
      opened.close()
    }
  }, [place])
  useEffect(() => {
    now.current = words
    if (words !== undefined)
      channel.current?.postMessage({ place, showing: JSON.parse(words) } satisfies Words)
  }, [place, words])
}

// ===== 3. Opening the window, on the second screen when the browser can =====
type Screens = {
  currentScreen: unknown
  screens: { availLeft: number; availTop: number; availWidth: number; availHeight: number }[]
}
export type Opened = 'placed' | 'drag' | 'blocked'

export async function openBeside(): Promise<Opened> {
  // Chrome and Edge know where the second screen is, once the person allows it.
  const ask = (window as { getScreenDetails?: () => Promise<Screens> }).getScreenDetails
  let second: Screens['screens'][number] | undefined
  if (ask && (window.screen as { isExtended?: boolean }).isExtended) {
    try {
      const all = await ask.call(window)
      second = all.screens.find((one) => one !== all.currentScreen)
    } catch {
      // Not allowed: the window opens here, and is dragged across.
    }
  }
  const where = second
    ? `popup,left=${second.availLeft},top=${second.availTop},width=${second.availWidth},height=${second.availHeight}`
    : 'popup,width=900,height=640'
  const opened = window.open(BESIDE_ADDRESS, 'amaramed-customer', where)
  if (!opened) return 'blocked'
  opened.focus()
  return second ? 'placed' : 'drag'
}
