/*
 * lib/sell/sell.ts: one sale: which expiry date each line comes from, the
 * total, and asking the database to make the sale.
 *
 * Why: request 384 (Anthony, 2026-12-29): "show the nearest expiry, but they
 * can decide to choose a different one." So the nearest good date is ticked
 * first, and the seller changes it with one tap.
 *
 * Never: sell from an expired date, or work out the final price. The database
 * checks the price, the date and what is left, every time.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { daysLeft, type Batch, type InStore } from '../stock/stock'
import { addUp, pricesOf, sellWays, times, type SoldAs } from './prices'

// ===== 1. Shapes =====
export type Take = { expires_on: string | null; units: number }
export type Line = { key: number; medicineId: number; way: SoldAs; count: number; take: Take[] }
export type PaidBy = 'cash' | 'transfer' | 'pos'
export const PAID_WORDS: Record<PaidBy, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS' }

export function canSell(role: string | undefined, canAdmin = false): boolean {
  return canAdmin || role === 'admin' || role === 'pharmacist' || role === 'sales'
}

// ===== 2. The dates =====
export const isExpired = (batch: Batch) =>
  Boolean(batch.expires_on) && daysLeft(batch.expires_on!) < 0

// What is left of each date once this sale's own lines are taken off.
export function leftAfter(batches: Batch[], lines: Line[], medicineId: number): Batch[] {
  const taken = lines.filter((line) => line.medicineId === medicineId).flatMap((line) => line.take)
  return batches.map((batch) => ({
    ...batch,
    remaining: taken
      .filter((one) => one.expires_on === batch.expires_on)
      .reduce((left, one) => left - one.units, batch.remaining),
  }))
}

// The nearest date that is still good and has some left.
export function nearestDate(batches: Batch[]): Batch | undefined {
  return batches.find((one) => !isExpired(one) && one.remaining > 0)
}

// How many come from each ticked date, in the order they were ticked.
// `short`: how many no ticked date has.
export function takeFrom(
  batches: Batch[],
  ticked: (string | null)[],
  needed: number,
): { take: Take[]; short: number } {
  let short = needed
  const take: Take[] = []
  for (const date of ticked) {
    const batch = batches.find((one) => one.expires_on === date)
    if (!batch || isExpired(batch)) continue
    const units = Math.min(short, Math.max(0, batch.remaining))
    if (units > 0) take.push({ expires_on: date, units })
    short -= units
  }
  return { take, short }
}

// One tap on a date. While the ticked ones are enough, a tap changes to the
// new one. When they are not, it is added. A second tap takes it off.
export function tapDate(
  batches: Batch[],
  ticked: (string | null)[],
  date: string | null,
  needed: number,
): (string | null)[] {
  if (ticked.includes(date)) return ticked.filter((one) => one !== date)
  return takeFrom(batches, ticked, needed).short === 0 ? [date] : [...ticked, date]
}

// ===== 3. A line and the total, at the prices on the list now =====
export type Priced = { line: Line; one: InStore; price: number; amount: number }

// Null: it left the store, or its price was taken away.
export function priceLine(line: Line, store: InStore[]): Priced | null {
  const one = store.find((each) => each.medicine.id === line.medicineId)
  if (!one) return null
  const price = pricesOf(one.medicine)[line.way]
  const way = sellWays(one.medicine).find((each) => each.way === line.way)
  const units = line.take.reduce((sum, each) => sum + each.units, 0)
  // The size of a pack was changed since: it must be picked again.
  if (!price || !way || way.size * line.count !== units) return null
  return { line, one, price, amount: times(price, line.count) }
}

export const totalOf = (lines: Priced[]) => addUp(lines.map((line) => line.amount))

// ===== 4. Making the sale =====
// `sure` false: no answer came back, so it may or may not have been sold. The
// same key is sent again, and the database never sells it twice.
// Exactly what the database is asked for, one line for each line of the sale.
export type SentLine = {
  medicine_id: number
  sold_as: SoldAs
  count: number
  price: number
  take: Take[]
}
export function toSend(lines: Priced[]): SentLine[] {
  return lines.map(({ line, price }) => ({
    medicine_id: line.medicineId,
    sold_as: line.way,
    count: line.count,
    price,
    take: line.take,
  }))
}

export type SaleAnswer = { number: number } | { problem: string; sure: boolean }

export async function makeSale(
  client: SupabaseClient,
  saleKey: string,
  paidBy: PaidBy,
  lines: SentLine[],
): Promise<SaleAnswer> {
  const { data, error } = await client.rpc('make_sale', {
    sale_key: saleKey,
    paid_by: paidBy,
    lines,
  })
  if (!error && Number(data) > 0) return { number: Number(data) }
  const words = error?.message ?? ''
  // The database's own refusals have a code. A lost connection has none, and
  // PGRST0 means the database itself could not be reached.
  const sure = /^(22|23|42|P0|PGRST[1-9])/.test(error?.code ?? '')
  if (!sure)
    return { problem: 'No answer came back. Press Try again: it is never sold twice.', sure }
  if (words.includes('has changed'))
    return { problem: `${words}. Check the new total, then confirm.`, sure }
  if (/^(Not enough|.* has expired|.* has no price)/.test(words))
    return { problem: `${words}. Take it out and choose again.`, sure }
  if (words.includes('Only the admin'))
    return { problem: 'Only the admin, the pharmacist or sales can sell.', sure }
  return { problem: 'It was not sold. Check each line and try again.', sure }
}
