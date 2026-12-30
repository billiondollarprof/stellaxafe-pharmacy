/*
 * lib/stock/useKeptStore.ts: what can be sold now, for the Sell screen. The
 * list kept on this device shows at once, then the fresh one takes its place.
 *
 * Why: request 389 (Anthony, 2026-12-30): "it loads immediately. They don't
 * have to wait." With no internet the kept list is what they sell from.
 *
 * Never: show a kept list without saying from when it is, once the internet has
 * failed.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { onChange } from '../live/changes'
import { noInternet, within } from '../offline/within'
import { useWaitingWords, waitingFrom } from '../sell/waiting'
import { keepStore, lessWaiting, readKept, type KeptStore } from './kept'
import { loadStock } from './stock'

const SLOW_MS = 10_000

export function useKeptStore(client: SupabaseClient, staffId: string) {
  const [kept, setKept] = useState<KeptStore | null>(null)
  const [failed, setFailed] = useState(false)

  // ===== 1. The fresh list, kept for next time =====
  const load = useCallback(async () => {
    try {
      const all = noInternet() ? 'slow' : await within(loadStock(client), SLOW_MS)
      if (all === 'slow') return setFailed(true)
      const store = all.filter((one) => one.medicine.is_active !== false)
      setKept({ store, at: Date.now() })
      setFailed(false)
      void keepStore(staffId, store)
    } catch {
      setFailed(true)
    }
  }, [client, staffId])

  // ===== 2. The kept one first, and again after each change =====
  useEffect(() => {
    void readKept(staffId).then((old) => old && setKept((now) => now ?? old))
    const timer = window.setTimeout(load, 0)
    const stop = onChange(client, 'records', () => void load())
    const again = () => void load()
    window.addEventListener('online', again)
    window.addEventListener('offline', again)
    return () => {
      window.clearTimeout(timer)
      stop()
      window.removeEventListener('online', again)
      window.removeEventListener('offline', again)
    }
  }, [load, client, staffId])

  // ===== 3. Less what was sold here and is not sent yet =====
  const words = useWaitingWords(staffId)
  const store = useMemo(
    () => (kept ? lessWaiting(kept.store, waitingFrom(words)) : null),
    [kept, words],
  )
  // When the kept list is all there is: its time.
  const oldFrom = failed && kept ? new Date(kept.at).toISOString() : null
  return { store, failed, oldFrom, load }
}
