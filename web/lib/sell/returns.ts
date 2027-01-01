/*
 * lib/sell/returns.ts: a medicine that comes back: who may take it, until
 * when, how many are left to return, and saving it.
 *
 * Why: request 390 (Anthony, 2026-12-31): "either the person who sold it or the
 * owner", within 24 hours or the place's own shorter time. With no store owner,
 * the seller or the admin.
 *
 * Never: treat an answer from here as the rule. The database checks the person,
 * the time, the number and the date again, every time.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { within } from '../offline/within'
import { joinBatches, type Batch } from '../stock/stock'
import { serverNow } from '../time/serverTime'
import type { Sale, SoldLine } from './history'
import { addUp, times } from './prices'
import { isExpired, takeFrom, type PaidBy, type SentLine, type Take } from './sell'

// ===== 1. Shapes =====
// Exactly what the database is asked for.
export type Returning = {
  line_id: number
  count: number
  reason: string
  to_shelf: boolean
  take: Take[] | null
}
export type GivenBy = 'cash' | 'transfer'
// A return waiting in Sell for the medicine it is changed for.
export type Change = {
  returnKey: string
  saleId: number
  receipt: number
  items: Returning[]
  total: number
}

export const REASONS = ['Wrong medicine', 'Changed their mind', 'Damaged', 'Expired']
// These never go back on the shelf.
export const SPOILT = ['Damaged', 'Expired']

// ===== 2. How long a place takes returns =====
export const RETURN_TIMES = [
  { minutes: 1440, words: '24 hours' },
  { minutes: 60, words: '1 hour' },
  { minutes: 15, words: '15 minutes' },
  { minutes: 0, words: 'No returns' },
]
export const timeWords = (minutes: number) =>
  RETURN_TIMES.find((one) => one.minutes === minutes)?.words ?? '24 hours'

export async function readReturnTime(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.from('places').select('return_minutes').maybeSingle()
  if (error) throw new Error('The time for returns could not be read.')
  return data?.return_minutes ?? 1440
}

// Null when it was saved, or the words to show.
export async function saveReturnTime(
  client: SupabaseClient,
  placeId: number,
  minutes: number,
): Promise<string | null> {
  const { data, error } = await client
    .from('places')
    .update({ return_minutes: minutes })
    .eq('id', placeId)
    .select('id')
  // No row back means nothing was saved.
  return error || !data?.length ? 'That was not saved. Try again.' : null
}

// ===== 3. Who, until when, and how many =====
// The store owner, or the admin of a place without one: the same people who
// may make a store owner (my_rights).
export const mayReturn = (sale: Pick<Sale, 'sold_by'>, me: string, inCharge: boolean) =>
  sale.sold_by === me || inCharge

export function leftOf(sale: Sale, line: SoldLine): number {
  return (sale.returns ?? [])
    .flatMap((one) => one.lines)
    .filter((one) => one.line_id === line.id)
    .reduce((left, one) => left - one.count, line.count)
}

export function canStillReturn(sale: Sale, minutes: number, now = serverNow()): boolean {
  return (
    now.getTime() < Date.parse(sale.created_at) + minutes * 60_000 &&
    sale.lines.some((line) => leftOf(sale, line) > 0)
  )
}

// The expiry dates this line was sold with, and how many of each have not gone
// back on the shelf yet.
export function datesOf(sale: Sale, line: SoldLine): Batch[] {
  const sold = (line.parts ?? []).map((one) => ({
    expires_on: one.batch?.expires_on ?? null,
    remaining: one.units,
  }))
  // Sold with no internet when the store had too few: the rest had the same date.
  const missing = line.units - sold.reduce((sum, one) => sum + one.remaining, 0)
  if (missing > 0 && joinBatches(sold).length === 1)
    sold.push({ expires_on: sold[0].expires_on, remaining: missing })
  const back = (sale.returns ?? [])
    .flatMap((one) => one.lines)
    .filter((one) => one.line_id === line.id)
    .flatMap((one) => one.parts ?? [])
    .map((one) => ({ expires_on: one.batch?.expires_on ?? null, remaining: -one.units }))
  return joinBatches([...sold, ...back]).filter((one) => one.remaining > 0)
}

// ===== 4. One line of the form, until it is whole =====
export type Choice = {
  count: number | null
  reason: string
  toShelf: boolean
  // The dates ticked. Null: nobody tapped one yet.
  ticked: (string | null)[] | null
}
export const freshChoice = (): Choice => ({ count: 1, reason: '', toShelf: false, ticked: null })

// What the choice comes to: the dates to tick, and whether it can go back on
// the shelf at all (spoilt, or no good date is known for that many).
export function weigh(sale: Sale, line: SoldLine, choice: Choice) {
  const units = (line.units / line.count) * (choice.count ?? 0)
  const dates = datesOf(sale, line)
  const good = dates.filter((one) => !isExpired(one))
  const shelf =
    !SPOILT.includes(choice.reason) &&
    good.reduce((sum, one) => sum + one.remaining, 0) >= Math.max(1, units)
  // One date sold: that is the one on it. More: the person looks at the pack.
  const ticked = choice.ticked ?? (dates.length === 1 ? [dates[0].expires_on] : [])
  const { take, short } = takeFrom(dates, ticked, units)
  const toShelf = shelf && choice.toShelf
  const whole =
    choice.count !== null &&
    choice.count <= leftOf(sale, line) &&
    choice.reason.trim().length >= 2 &&
    (!toShelf || short === 0)
  const item: Returning | null = whole
    ? {
        line_id: line.id,
        count: choice.count!,
        reason: choice.reason.trim(),
        to_shelf: toShelf,
        take: toShelf ? take : null,
      }
    : null
  return { units, dates, shelf, toShelf, ticked, short, item }
}

export const moneyBack = (sale: Sale, items: Pick<Returning, 'line_id' | 'count'>[]) =>
  addUp(
    items.map((item) =>
      times(sale.lines.find((line) => line.id === item.line_id)?.price ?? 0, item.count),
    ),
  )

// ===== 5. The reasons other people typed with Other =====
export async function loadReasons(client: SupabaseClient): Promise<string[]> {
  const { data } = await client.rpc('return_reasons')
  const typed = Array.isArray(data) ? (data as string[]) : []
  return [...REASONS, ...typed.filter((one) => !REASONS.includes(one))]
}

// ===== 6. Saving it =====
export type Returned = {
  number: number
  total: number
  used: number
  given: number
  sale_number: number | null
}
// `sure` false: no answer came back. The same key is sent again, and the
// database never takes the same return twice.
export type ReturnAnswer = Returned | { problem: string; sure: boolean }

// A medicine changed for another: the return and the new sale, saved together.
export async function finishChange(
  client: SupabaseClient,
  change: Change,
  saleKey: string,
  sent: { paidBy: PaidBy; givenBy?: GivenBy | null; lines: SentLine[] },
): Promise<{ number: number | null } | Extract<ReturnAnswer, { problem: string }>> {
  const answer = await saveReturn(client, change, sent.givenBy ?? null, {
    sale_key: saleKey,
    paid_by: sent.paidBy,
    lines: sent.lines,
  })
  return 'problem' in answer ? answer : { number: answer.sale_number }
}

const SLOW_MS = 20_000
const UNSURE = 'No answer came back. Press Try again: it is never saved twice.'
// A return is never kept to send later: the money and the shelf need an answer.
export const NO_INTERNET = 'A return needs the internet. Try again when it is back.'

export async function saveReturn(
  client: SupabaseClient,
  change: Pick<Change, 'returnKey' | 'saleId' | 'items'>,
  givenBy: GivenBy | null,
  newSale: { sale_key: string; paid_by: PaidBy; lines: SentLine[] } | null = null,
): Promise<ReturnAnswer> {
  const answer = await within(
    client.rpc('save_return', {
      return_key: change.returnKey,
      sale: change.saleId,
      items: change.items,
      given_by: givenBy,
      new_sale: newSale,
    }),
    SLOW_MS,
  )
  if (answer === 'slow') return { problem: UNSURE, sure: false }
  const { data, error } = answer
  if (!error && data && typeof data === 'object' && 'number' in data) return data as Returned
  const words = error?.message ?? ''
  const sure =
    /^(22|23|42|P0|PGRST[12])/.test(error?.code ?? '') && !words.startsWith('permission denied')
  if (!sure) return { problem: UNSURE, sure }
  if (
    /^(The time|This pharmacy|That is more|It was not sold|It has expired|Only the person)/.test(
      words,
    )
  )
    return { problem: `${words}.`, sure }
  if (/has changed|^Not enough|has expired|no price/.test(words))
    return { problem: `${words}. Take it out and choose again.`, sure }
  return { problem: 'It was not saved. Check it and try again.', sure }
}
