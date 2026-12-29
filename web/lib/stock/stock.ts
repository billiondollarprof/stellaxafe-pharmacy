/*
 * lib/stock/stock.ts: what is in the store: reading it, the words for a
 * number and an expiry date, and putting stock in.
 *
 * Why: Anthony, 2026-12-29 (request 374): the expiry date and the number are
 * what put a medicine in the store. Two expiry dates are two lines, and what
 * is left is shown by its dates. When the last one is sold, it leaves the
 * list of what is in the store and stays in the search.
 *
 * Numbers are kept in the smallest unit (tablets), and shown in packs.
 *
 * Never: decide who may put stock in. The database does, every time.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MedicineKind, MedicineUnit } from '../medicines/medicines'
import { unitWord } from '../medicines/medicines'
import { hospitalDay } from '../time/zone'

// ===== 1. Shapes =====
export type StockMedicine = {
  id: number
  name: string
  strength: string | null
  unit: MedicineUnit
  kind: MedicineKind
  per_card: number | null
  per_pack: number | null
  prescription_only?: boolean
}
// One expiry date of one medicine. No date: a supply with none on it.
export type Batch = { expires_on: string | null; remaining: number }
export type InStore = { medicine: StockMedicine; total: number; batches: Batch[] }

// ===== 2. Dates =====
// A pack says "06/2028", which means it is good to the end of that month.
export function lastDay(year: number, month: number): string {
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return exactDay(year, month, day)
}

export function exactDay(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// "June 2028", or "10 June 2028" when the pack shows a day.
export function expiryWords(date: string | null): string {
  if (!date) return 'No expiry date'
  const [year, month] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: date === lastDay(year, month) ? undefined : 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${date}T00:00:00Z`))
}

// Whole days from today to the expiry date. Below 0: it has expired.
export function daysLeft(date: string, today = hospitalDay(new Date())): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}

export type ExpiryState = 'expired' | 'close' | null

export function expiryState(date: string | null, alertDays: number, today?: string): ExpiryState {
  if (!date) return null
  const left = daysLeft(date, today)
  return left < 0 ? 'expired' : left <= alertDays ? 'close' : null
}

// ===== 3. Numbers =====
// "3 packs and 20 tablets"; "45 capsules" when the pack size is not known.
export function countWords(
  count: number,
  medicine: Pick<StockMedicine, 'unit' | 'per_pack'>,
): string {
  const say = (number: number) =>
    `${number.toLocaleString('en-GB')} ${unitWord(medicine.unit, number)}`
  const size = medicine.per_pack ?? 0
  if (size < 2 || count < size) return say(count)
  const packs = Math.floor(count / size)
  const over = count % size
  const inPacks = `${packs.toLocaleString('en-GB')} ${packs === 1 ? 'pack' : 'packs'}`
  return over === 0 ? inPacks : `${inPacks} and ${say(over)}`
}

// What a person can count in: packs, cards, or the unit itself.
export type CountIn = { label: string; size: number }

export function waysToCount(medicine: StockMedicine): CountIn[] {
  const unit = unitWord(medicine.unit, 2)
  const ways: CountIn[] = []
  if ((medicine.per_pack ?? 0) > 1) ways.push({ label: 'Packs', size: medicine.per_pack! })
  if ((medicine.per_card ?? 0) > 1 && medicine.per_card !== medicine.per_pack)
    ways.push({ label: 'Cards', size: medicine.per_card! })
  ways.push({ label: unit[0].toUpperCase() + unit.slice(1), size: 1 })
  return ways
}

// ===== 4. Joining the lines of one medicine =====
export type StockLine = {
  medicine_id: number
  expires_on: string | null
  remaining: number
  medicine: StockMedicine | null
}

// The same date from two deliveries is one line. The nearest date is first,
// because it is sold first; no date is last.
export function joinBatches(batches: Batch[]): Batch[] {
  const byDate = new Map<string | null, number>()
  for (const one of batches)
    byDate.set(one.expires_on, (byDate.get(one.expires_on) ?? 0) + one.remaining)
  return [...byDate]
    .map(([expires_on, remaining]) => ({ expires_on, remaining }))
    .sort((a, b) => (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999'))
}

export function groupStock(lines: StockLine[]): InStore[] {
  const groups = new Map<number, { medicine: StockMedicine; batches: Batch[] }>()
  for (const line of lines) {
    // No medicine: it still waits to be confirmed, and this person cannot see it.
    if (!line.medicine || line.remaining < 1) continue
    const group = groups.get(line.medicine_id) ?? { medicine: line.medicine, batches: [] }
    group.batches.push({ expires_on: line.expires_on, remaining: line.remaining })
    groups.set(line.medicine_id, group)
  }
  return [...groups.values()]
    .map(({ medicine, batches }) => ({
      medicine,
      batches: joinBatches(batches),
      total: batches.reduce((sum, one) => sum + one.remaining, 0),
    }))
    .sort(
      (a, b) =>
        a.medicine.name.localeCompare(b.medicine.name) ||
        (a.medicine.strength ?? '').localeCompare(b.medicine.strength ?? ''),
    )
}

// ===== 5. Reading =====
const PAGE = 1000

// Everything in the store now, or one medicine's part of it.
export async function loadStock(client: SupabaseClient, medicineId?: number): Promise<InStore[]> {
  const all: StockLine[] = []
  // Supabase gives at most 1,000 rows at a time.
  for (let from = 0; ; from += PAGE) {
    let asked = client
      .from('stock_batches')
      .select(
        'medicine_id, expires_on, remaining, medicine:medicines(id, name, strength, unit, kind, per_card, per_pack, prescription_only)',
      )
      .gt('remaining', 0)
    if (medicineId) asked = asked.eq('medicine_id', medicineId)
    const { data, error } = await asked.order('id').range(from, from + PAGE - 1)
    if (error) throw new Error('The store could not be read.')
    all.push(...((data ?? []) as unknown as StockLine[]))
    if ((data ?? []).length < PAGE) return groupStock(all)
  }
}

export const ALERT_CHOICES = [30, 60, 90, 120, 180]
export const USUAL_ALERT = 90

export async function readAlertDays(client: SupabaseClient): Promise<number> {
  const { data } = await client.from('places').select('expiry_alert_days').maybeSingle()
  return data?.expiry_alert_days ?? USUAL_ALERT
}

// Null when it was saved, or the words to show.
export async function saveAlertDays(
  client: SupabaseClient,
  placeId: number,
  days: number,
): Promise<string | null> {
  const { data, error } = await client
    .from('places')
    .update({ expiry_alert_days: days })
    .eq('id', placeId)
    .select('id')
  // No row back means nothing was saved.
  return error || !data?.length ? 'That was not saved. Try again.' : null
}

// ===== 6. Putting stock in =====
export type ComingIn = { expires_on: string | null; count: number }

export async function stockIn(
  client: SupabaseClient,
  medicineId: number,
  lines: ComingIn[],
): Promise<string | null> {
  const { error } = await client.rpc('stock_in', { med_id: medicineId, lines })
  if (!error) return null
  const words = error.message ?? ''
  if (words.includes('Already saved')) return 'This was already saved a moment ago.'
  if (words.includes('Only the admin'))
    return 'Only the admin, the pharmacist or the store keeper can do this.'
  if (words.includes('already expired')) return 'One of the dates has already passed.'
  return 'It could not be saved. Check the internet and try again.'
}

// Sales see the store but do not put stock in (the database checks again).
export function canStockIn(role: string | undefined, canAdmin = false): boolean {
  return canAdmin || role === 'admin' || role === 'pharmacist' || role === 'store_keeper'
}
