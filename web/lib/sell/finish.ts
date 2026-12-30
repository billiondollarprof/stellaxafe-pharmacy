/*
 * lib/sell/finish.ts: finishing a sale: kept on this device first, then sent.
 *
 * Why: request 389 (Anthony, 2026-12-30): "they do payment even when the
 * network is not strong... the system will keep the log. And when internet
 * comes, the system then uploads the log."
 *
 *   - An answer in time: the ordinary sale, with its receipt number.
 *   - The database refuses it (a changed price, not enough): the seller is told
 *     now, while the customer is there, and nothing is kept.
 *   - No internet, or no answer: it stays on this device and is sent later by
 *     components/offline/SalesSender.tsx.
 *
 * Never: say "sold" for a sale that is neither in the database nor safely on
 * this device.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { noInternet, within } from '../offline/within'
import { makeSale, type SaleAnswer } from './sell'
import { addWaiting, changeWaiting, dropWaiting } from './waiting'
import type { Basket } from './useBasket'

const SLOW_MS = 8000
// Longer than all the waiting below, so the sender never sends it meanwhile.
const HOLD_MS = 25_000

export type Finished = { number: number | null } | Extract<SaleAnswer, { problem: string }>

export async function finishSale(
  client: SupabaseClient,
  staffId: string,
  saleKey: string,
  sent: NonNullable<Basket['sent']>,
): Promise<Finished> {
  const safe = addWaiting(staffId, {
    saleKey,
    paidBy: sent.paidBy,
    lines: sent.lines,
    receipt: { ...sent.receipt, number: null },
    holdUntil: Date.now() + HOLD_MS,
  })
  const keepIt = (): Finished => {
    changeWaiting(staffId, saleKey, { holdUntil: 0 })
    return { number: null }
  }
  if (safe && noInternet()) return keepIt()
  // Their pass ran out and cannot be made fresh: the same as no internet.
  const pass = await within(client.auth.getSession(), 5000)
  if (safe && (pass === 'slow' || !pass.data.session)) return keepIt()

  const answer = safe
    ? await within(makeSale(client, saleKey, sent.paidBy, sent.lines), SLOW_MS)
    : await makeSale(client, saleKey, sent.paidBy, sent.lines)
  if (answer === 'slow') return keepIt()
  if ('problem' in answer && !answer.sure && safe) return keepIt()
  if (safe) dropWaiting(staffId, saleKey)
  return answer
}
