/*
 * lib/screen/till.ts: which customer's screen this till (this device) shows its
 * sales on.
 *
 * Why: request 374. The screen stands beside a till, so the device remembers
 * it, and it carries on when the next seller signs in on the same device.
 *
 * Never: treat this as the permission. The database checks that the person
 * sells, and that the screen is their place's.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { signaller, type Showing } from './showing'

export type Screen = { id: number; number: number; code: string }

// ===== 1. Remembered on the device, one for each place =====
const PLACE = 'amaramed-till-screen'
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((one) => one())
const read = (placeId: number) => {
  try {
    return localStorage.getItem(`${PLACE}-${placeId}`)
  } catch {
    return null
  }
}
export function setTill(placeId: number, screen: Screen | null) {
  try {
    if (screen) localStorage.setItem(`${PLACE}-${placeId}`, JSON.stringify(screen))
    else localStorage.removeItem(`${PLACE}-${placeId}`)
  } catch {
    // A device that keeps nothing cannot have a screen.
  }
  tell()
}
export function useTill(placeId: number): Screen | null {
  const kept = useSyncExternalStore(
    (run) => {
      listeners.add(run)
      return () => listeners.delete(run)
    },
    () => read(placeId),
    () => null,
  )
  try {
    return kept ? (JSON.parse(kept) as Screen) : null
  } catch {
    return null
  }
}

// ===== 2. Connecting, and disconnecting =====
export async function connectScreen(
  client: SupabaseClient,
  typed: string,
): Promise<Screen | { problem: string }> {
  const { data, error } = await client.rpc('connect_screen', { typed })
  if (!error && data && typeof data === 'object' && 'id' in data) {
    const screen = data as Screen
    // The screen is waiting for this, and goes to the welcome at once.
    const way = signaller(client, screen.code)
    window.setTimeout(way.send, 600)
    window.setTimeout(way.close, 3000)
    return screen
  }
  const words = error?.message ?? ''
  if (words.includes('not a screen code'))
    return { problem: 'Check the 6 letters and numbers on the screen.' }
  if (words.includes('already connected'))
    return { problem: 'That screen is connected already. Check the code on it.' }
  if (words.includes('Too many')) return { problem: 'You have 20 screens. Disconnect one first.' }
  if (words.includes('Only somebody who sells')) return { problem: 'Your role does not sell.' }
  return { problem: 'It did not connect. Check the internet and try again.' }
}

export async function disconnectScreen(client: SupabaseClient, screen: Screen): Promise<boolean> {
  const { error } = await client.rpc('disconnect_screen', { screen_id: screen.id })
  if (error) return false
  const way = signaller(client, screen.code)
  window.setTimeout(way.send, 600)
  window.setTimeout(way.close, 3000)
  return true
}

// The place's screens, for a till that has none yet.
export async function loadScreens(client: SupabaseClient): Promise<Screen[]> {
  const { data } = await client
    .from('screens')
    .select('id, number, code')
    .eq('is_on', true)
    .order('number')
  return (data ?? []) as Screen[]
}

// ===== 3. Keep the screen in step with the sale =====
// Only the newest matters, and they go one after another, so an older one can
// never arrive last. No network: it tries again until it goes. Undefined: the
// sale is not known yet, so the screen keeps what it has.
export function useShowOnScreen(
  client: SupabaseClient,
  placeId: number,
  showing: Showing | null | undefined,
) {
  const screen = useTill(placeId)
  const id = screen?.id ?? null
  const code = screen?.code ?? null
  const words = showing === undefined ? undefined : JSON.stringify(showing)
  const newest = useRef<() => void>(() => undefined)
  const wanted = useRef(words)

  useEffect(() => {
    if (id === null || !code) return
    const way = signaller(client, code)
    let sent: string | undefined
    let busy = false
    let closed = false
    let timer: number | undefined
    const send = async () => {
      if (busy || closed) return
      busy = true
      while (!closed && sent !== wanted.current) {
        const next = wanted.current as string
        const { data, error } = await client.rpc('show_on_screen', {
          screen_id: id,
          sale: JSON.parse(next),
        })
        if (error) {
          timer = window.setTimeout(() => void send(), 3000)
          break
        }
        // False: somebody disconnected it. This till lets it go.
        if (data === false) {
          setTill(placeId, null)
          break
        }
        sent = next
        way.send()
      }
      busy = false
    }
    newest.current = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void send(), 100)
    }
    newest.current()
    return () => {
      closed = true
      window.clearTimeout(timer)
      newest.current = () => undefined
      way.close()
    }
  }, [client, id, code, placeId])

  useEffect(() => {
    if (words === undefined) return
    wanted.current = words
    newest.current()
  }, [words])
}
