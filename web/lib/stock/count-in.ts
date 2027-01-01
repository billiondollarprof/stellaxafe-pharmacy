/*
 * lib/stock/count-in.ts: how a delivery came (packs, cards, tablets, cartons)
 * and how many of the smallest unit are in each.
 *
 * Why: Anthony, 2026-12-29 (request 380): the units have to be the ones the
 * pharmacy receives in. As QuickBooks and the pharmacy systems do it: the
 * store counts in the smallest unit, and a person counts in what is in front
 * of them. A size nobody has entered is asked once, then remembered.
 *
 * Never: guess a size. Until it is known there is no total.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { unitWord, type MedicineUnit } from '../medicines/medicines'
import type { StockMedicine } from './stock'

// ===== 1. Shapes =====
export type Way = 'pack' | 'card' | 'unit' | 'carton'
// All in the smallest unit. A carton that is asked is asked in packs first.
export type Sizes = { card: number | null; pack: number | null; carton: number | null }

export function sizesOf(medicine: StockMedicine): Sizes {
  return {
    card: medicine.per_card,
    pack: medicine.per_pack,
    carton: medicine.per_carton ?? null,
  }
}

// Things that come on cards, in packs.
const ON_CARDS: MedicineUnit[] = ['tablet', 'capsule', 'suppository', 'pessary']
// Things that are usually counted one by one: a pack is offered only when its
// size is already known.
const ONE_BY_ONE: MedicineUnit[] = [
  'bottle',
  'tube',
  'inhaler',
  'box',
  'pack',
  'roll',
  'set',
  'kit',
  'strip',
]

// ===== 2. What a person can count in =====
export function waysToCount(medicine: StockMedicine): Way[] {
  const ways: Way[] = []
  const packKnown = (medicine.per_pack ?? 0) > 1
  if (packKnown || !ONE_BY_ONE.includes(medicine.unit)) ways.push('pack')
  // One card in a pack: the pack says it already.
  const onlyCard = packKnown && medicine.per_card === medicine.per_pack
  if (ON_CARDS.includes(medicine.unit) && medicine.kind === 'medicine' && !onlyCard)
    ways.push('card')
  return [...ways, 'unit', 'carton']
}

// Tablets come in packs. Anything else starts in packs only when the size is
// known, and one by one when it is not.
export function usualWay(medicine: StockMedicine): Way {
  if ((medicine.per_pack ?? 0) > 1) return 'pack'
  return ON_CARDS.includes(medicine.unit) ? 'pack' : 'unit'
}

const WORDS: Record<Exclude<Way, 'unit'>, [string, string]> = {
  pack: ['pack', 'packs'],
  card: ['card', 'cards'],
  carton: ['carton', 'cartons'],
}

export function wayWord(way: Way, medicine: Pick<StockMedicine, 'unit'>, count = 2): string {
  if (way === 'unit') return unitWord(medicine.unit, count)
  return WORDS[way][count === 1 ? 0 : 1]
}

// ===== 3. The sizes a way needs that nobody has entered yet =====
// A carton holds packs when this medicine comes in packs, so the size of a
// pack is asked first.
export function cartonHolds(medicine: StockMedicine): 'pack' | 'unit' {
  return usualWay(medicine) === 'pack' ? 'pack' : 'unit'
}

export function missingSizes(way: Way, medicine: StockMedicine): Exclude<Way, 'unit'>[] {
  const known = sizesOf(medicine)
  if (way === 'unit' || known[way]) return []
  if (way === 'carton' && cartonHolds(medicine) === 'pack' && !known.pack) return ['pack', 'carton']
  return [way]
}

// How many of the smallest unit are in one. Null: not known yet.
export function sizeOf(way: Way, sizes: Sizes): number | null {
  return way === 'unit' ? 1 : sizes[way]
}

// ===== 4. Remembering =====
// After the stock is in. When it cannot be kept, the stock is still right and
// the size is asked again next time, so nobody is stopped.
export async function rememberSizes(
  client: SupabaseClient,
  medicineId: number,
  sizes: Partial<Sizes>,
): Promise<boolean> {
  const { error } = await client.rpc('remember_sizes', {
    med_id: medicineId,
    card_size: sizes.card ?? null,
    pack_size: sizes.pack ?? null,
    carton_size: sizes.carton ?? null,
  })
  return !error
}
