/*
 * lib/sell/waiting.ts: sales made on this device that the database does not
 * have yet, and sending them.
 *
 * Why: request 389 (Anthony, 2026-12-30): "there's still a code that kind of
 * secures that sales log so that it can last even when they refresh the
 * computer. The log is still there, so it can be uploaded to the internet, so
 * nothing is lost."
 *
 * Every sale is written here BEFORE it is sent, and leaves only when the
 * database has given its receipt number, or has refused it while the seller was
 * still there to see why. The sale's own key means it is never sold twice.
 *
 * Kept per person, and not wiped at sign out: it is sent when that person signs
 * in here again.
 *
 * Never: throw one away. One the database refuses stays, with the reason.
 */
import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReceiptOf } from './receipt'
import type { PaidBy, SentLine } from './sell'

export type WaitingSale = {
  saleKey: string
  paidBy: PaidBy
  lines: SentLine[]
  // As the seller and the customer saw it. Its time is when it was sold.
  receipt: ReceiptOf
  // Being sent by the screen itself until then, so the sender leaves it.
  holdUntil: number
  refused?: string
}

const START = 'pharmacy-sales-waiting-'
const CHANGED = 'pharmacy-sales-waiting-changed'

// ===== 1. Read and write =====
function readWords(staffId: string): string {
  try {
    return localStorage.getItem(START + staffId) ?? '[]'
  } catch {
    return '[]'
  }
}
function parse(words: string): WaitingSale[] {
  try {
    const all = JSON.parse(words) as WaitingSale[]
    return Array.isArray(all) ? all : []
  } catch {
    return []
  }
}
export const readWaiting = (staffId: string) => parse(readWords(staffId))

// False: this device could not keep it.
function write(staffId: string, sales: WaitingSale[]): boolean {
  const words = JSON.stringify(sales)
  try {
    if (sales.length) localStorage.setItem(START + staffId, words)
    else localStorage.removeItem(START + staffId)
  } catch {
    return false
  }
  window.dispatchEvent(new Event(CHANGED))
  return sales.length === 0 || readWords(staffId) === words
}

export function addWaiting(staffId: string, sale: WaitingSale): boolean {
  // Ask the browser not to clear it when the device is full. No question shows.
  void navigator.storage?.persist?.().catch(() => false)
  const others = readWaiting(staffId).filter((one) => one.saleKey !== sale.saleKey)
  return write(staffId, [...others, sale])
}
export const dropWaiting = (staffId: string, saleKey: string) =>
  write(
    staffId,
    readWaiting(staffId).filter((one) => one.saleKey !== saleKey),
  )
export const changeWaiting = (staffId: string, saleKey: string, change: Partial<WaitingSale>) =>
  write(
    staffId,
    readWaiting(staffId).map((one) => (one.saleKey === saleKey ? { ...one, ...change } : one)),
  )

// ===== 2. For the screens =====
function listenWaiting(run: () => void) {
  window.addEventListener(CHANGED, run)
  // Another window of this app on the same device.
  window.addEventListener('storage', run)
  return () => {
    window.removeEventListener(CHANGED, run)
    window.removeEventListener('storage', run)
  }
}
// The words are compared, so a screen draws again only when something changed.
export function useWaitingWords(staffId: string): string {
  return useSyncExternalStore(
    listenWaiting,
    () => readWords(staffId),
    () => '[]',
  )
}
export const waitingFrom = parse

// ===== 3. Sending one =====
// 'later': no internet, or nobody can say. Anything else is the reason.
export async function sendWaiting(
  client: SupabaseClient,
  sale: WaitingSale,
): Promise<{ number: number } | 'later' | { refused: string }> {
  try {
    // Without the person's own pass the database would refuse a good sale.
    const { data: pass } = await client.auth.getSession()
    if (!pass.session) return 'later'
    const { data, error } = await client.rpc('send_late_sale', {
      sale_key: sale.saleKey,
      paid_by: sale.paidBy,
      lines: sale.lines,
      sold_at: sale.receipt.when,
    })
    const number = Number((data as { number?: number } | null)?.number)
    if (!error && number > 0) return { number }
    const words = error?.message ?? ''
    // Only the database's own words about this sale are a refusal.
    if (/never on the list|had expired|not on your list|not right|not complete/.test(words))
      return { refused: words }
    if (/Only the store owner|belongs to somebody else/.test(words)) return { refused: words }
    return 'later'
  } catch {
    return 'later'
  }
}
