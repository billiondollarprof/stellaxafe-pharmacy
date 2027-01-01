/*
 * lib/sell/prices.ts: the prices of a medicine, in naira: reading what a
 * person typed, showing it, what a medicine can be sold as, and saving.
 *
 * Why: requests 374 and 384 (Anthony, 2026-12-29): a price for a pack, a card
 * and a single, entered once when stock is received, and remembered.
 *
 * Never: decide who may change a price. The database does, every time.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { wayWord } from '../stock/count-in'
import type { StockMedicine } from '../stock/stock'

// ===== 1. Shapes =====
export type SoldAs = 'pack' | 'card' | 'unit'
export type Prices = Record<SoldAs, number | null>

export function pricesOf(medicine: StockMedicine): Prices {
  return {
    pack: medicine.price_pack ?? null,
    card: medicine.price_card ?? null,
    unit: medicine.price_unit ?? null,
  }
}

// ===== 2. Money =====
// "₦4,500", or "₦4,500.50" when there is kobo. Money back is "−₦500".
export function naira(amount: number): string {
  const kobo = Math.round(amount * 100) % 100 !== 0
  return `${amount < 0 ? '−' : ''}₦${Math.abs(amount).toLocaleString('en-GB', {
    minimumFractionDigits: kobo ? 2 : 0,
    maximumFractionDigits: 2,
  })}`
}

// Counted in kobo, so 3 at ₦0.10 is ₦0.30 and nothing is lost.
export function times(price: number, count: number): number {
  return (Math.round(price * 100) * count) / 100
}
export function addUp(amounts: number[]): number {
  return amounts.reduce((sum, one) => sum + Math.round(one * 100), 0) / 100
}

// "4,500" or "4500.50" to a number. Null: empty, or not a price.
export function readPrice(typed: string): number | null {
  const clean = typed.replace(/[₦,\s]/g, '')
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(clean)) return null
  const price = Number(clean)
  return price > 0 && price <= 10000000 ? price : null
}

// ===== 3. What it can be sold as, the biggest first =====
// A pack or a card only when its size is known, and is more than 1. One card
// in a pack is the pack.
export function sellWays(
  medicine: StockMedicine,
  sizes = { card: medicine.per_card, pack: medicine.per_pack },
): { way: SoldAs; size: number }[] {
  const ways: { way: SoldAs; size: number }[] = []
  if ((sizes.pack ?? 0) > 1) ways.push({ way: 'pack', size: sizes.pack! })
  if ((sizes.card ?? 0) > 1 && sizes.card !== sizes.pack)
    ways.push({ way: 'card', size: sizes.card! })
  return [...ways, { way: 'unit', size: 1 }]
}

// "₦4,500 a pack · ₦500 a card". Empty: no price yet.
export function priceWords(medicine: StockMedicine): string {
  const prices = pricesOf(medicine)
  return sellWays(medicine)
    .filter(({ way }) => prices[way])
    .map(({ way }) => `${naira(prices[way]!)} a ${wayWord(way, medicine, 1)}`)
    .join(' · ')
}

// ===== 4. Saving =====
// Left out: stays as it is. 0: taken away. Null when it was saved.
export async function savePrices(
  client: SupabaseClient,
  medicineId: number,
  prices: Partial<Record<SoldAs, number>>,
): Promise<string | null> {
  if (Object.keys(prices).length === 0) return null
  const { error } = await client.rpc('set_prices', {
    med_id: medicineId,
    unit_price: prices.unit ?? null,
    card_price: prices.card ?? null,
    pack_price: prices.pack ?? null,
  })
  if (!error) return null
  return /Only the admin|Your role cannot/.test(error.message ?? '')
    ? 'Your role cannot change a price.'
    : 'The price was not saved. Try again.'
}
