/*
 * lib/medicines/medicines.ts: the pharmacy's medicine list. Reading it,
 * finding a medicine, and the four changes (add, edit, confirm, teach a
 * barcode), each through the database's own function.
 *
 * Why: plan step 2 (docs/PLAN.md) and Anthony's words: request 286, each
 * medicine opens its own menu of strengths; request 305, a medicine is found
 * by search, scan or voice. The "nearest" words below are what voice uses to
 * show the 2 or 3 medicines closest to what it heard.
 *
 * Never: decide who may change the list. The database decides that, for
 * every line, every time. This file only asks.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

// ===== 1. Shapes =====
export type MedicineUnit =
  | 'tablet'
  | 'capsule'
  | 'bottle'
  | 'sachet'
  | 'vial'
  | 'ampoule'
  | 'tube'
  | 'suppository'
  | 'pessary'
  | 'inhaler'
  | 'piece'
  | 'pack'
  | 'box'
  | 'roll'
  | 'pair'
  | 'set'
  | 'strip'
  | 'kit'

// A medicine, or a supply such as a syringe or gloves (request 306).
export type MedicineKind = 'medicine' | 'supply'

export type Medicine = {
  id: number
  name: string
  // What is in it, so "paracetamol" finds Panadol too.
  ingredient?: string | null
  // Strictly controlled, such as tramadol. A reminder only: it never stops a sale.
  prescription_only?: boolean
  strength: string | null
  unit: MedicineUnit
  kind: MedicineKind
  per_card: number | null
  per_pack: number | null
  per_carton?: number | null
  status: 'standard' | 'pending'
  source: 'pharmacy' | 'staff' | 'starter'
  is_active: boolean
  added_by: string | null
  confirmed_at: string | null
  barcodes: { code: string }[]
}

// One name, with all its strengths: one menu on the screen.
export type MedicineGroup = { name: string; lines: Medicine[] }

export type MedicineForm = {
  name: string
  strength: string
  unit: MedicineUnit
  kind: MedicineKind
  per_card: number | null
  per_pack: number | null
}

// ===== 2. Words for the screen =====
export const UNITS: [MedicineUnit, string, string][] = [
  ['tablet', 'Tablet', 'tablets'],
  ['capsule', 'Capsule', 'capsules'],
  ['bottle', 'Bottle', 'bottles'],
  ['sachet', 'Sachet', 'sachets'],
  ['vial', 'Vial', 'vials'],
  ['ampoule', 'Ampoule', 'ampoules'],
  ['tube', 'Tube', 'tubes'],
  ['suppository', 'Suppository', 'suppositories'],
  ['pessary', 'Pessary', 'pessaries'],
  ['inhaler', 'Inhaler', 'inhalers'],
  ['piece', 'Piece', 'pieces'],
  ['pack', 'Pack', 'packs'],
  ['box', 'Box', 'boxes'],
  ['roll', 'Roll', 'rolls'],
  ['pair', 'Pair', 'pairs'],
  ['set', 'Set', 'sets'],
  ['strip', 'Strip', 'strips'],
  ['kit', 'Kit', 'kits'],
]

export function unitWord(unit: MedicineUnit, count = 1): string {
  const found = UNITS.find(([key]) => key === unit)
  if (!found) return unit
  return count === 1 ? found[1].toLowerCase() : found[2]
}

// The usual values, so most lines are picked, not typed (pick, never type).
export const COMMON_STRENGTHS = [
  '5 mg',
  '10 mg',
  '20 mg',
  '50 mg',
  '100 mg',
  '200 mg',
  '250 mg',
  '400 mg',
  '500 mg',
  '1 g',
  '100 ml',
  '5 ml',
]
// The usual sizes of a supply: gloves, bandages, syringes, cannulas.
export const COMMON_SIZES = [
  'Small',
  'Medium',
  'Large',
  'Adult',
  'Child',
  '2 ml',
  '5 ml',
  '10 ml',
  '7.5 cm',
  '10 cm',
  '22G',
  '24G',
]
export const COMMON_PER_CARD = [4, 6, 10, 12, 14, 20, 28, 30]
// In the smallest unit, like a pack: 10 packs of 100 tablets are 1,000.
export const COMMON_PER_CARTON = [12, 24, 50, 100, 500, 1000]
export const COMMON_PER_PACK = [10, 20, 30, 50, 100, 200, 500, 1000]

// "500 mg · capsule · 10 a card · 100 a pack"
export function lineWords(line: Medicine): string {
  const parts = [line.strength ?? 'No strength', unitWord(line.unit)]
  if (line.per_card) parts.push(`${line.per_card} a card`)
  if (line.per_pack) parts.push(`${line.per_pack} a pack`)
  if (line.per_carton) parts.push(`${line.per_carton.toLocaleString('en-GB')} a carton`)
  return parts.join(' · ')
}

// The small word on a line that is not settled yet.
export function lineState(line: Medicine): 'off' | 'pending' | null {
  if (!line.is_active) return 'off'
  if (line.status === 'pending') return 'pending'
  return null
}

// ===== 3. Reading the list =====
const PAGE = 1000

export async function loadMedicines(client: SupabaseClient): Promise<Medicine[]> {
  // Supabase gives at most 1,000 rows at a time, and a pharmacy starts with
  // more, so the list is read in pages until a page is not full.
  const all: Medicine[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from('medicines')
      .select(
        'id, name, ingredient, prescription_only, strength, unit, kind, per_card, per_pack, per_carton, status, source, is_active, added_by, confirmed_at, barcodes:medicine_barcodes(code)',
      )
      .order('name')
      .order('strength')
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw new Error('The medicine list could not be read.')
    all.push(...((data ?? []) as Medicine[]))
    if ((data ?? []).length < PAGE) return all
  }
}

// Lines with the same name (any letter case) become one menu, A to Z.
export function groupMedicines(lines: Medicine[]): MedicineGroup[] {
  const groups = new Map<string, MedicineGroup>()
  for (const line of lines) {
    const key = line.name.trim().toLowerCase()
    const group = groups.get(key)
    if (group) group.lines.push(line)
    else groups.set(key, { name: line.name.trim(), lines: [line] })
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name))
}

// ===== 4. Finding a medicine =====
// The start of the text, or of any word in it.
function hasWord(text: string, letters: string): boolean {
  const lower = text.toLowerCase()
  return lower.startsWith(letters) || lower.split(/[\s-]+/).some((word) => word.startsWith(letters))
}

// Search: names that start with the letters first, then names with a word
// that starts with them ("clav" finds "Amoxicillin and clavulanic acid").
export function findGroups(groups: MedicineGroup[], typed: string): MedicineGroup[] {
  const letters = typed.trim().toLowerCase()
  if (!letters) return groups
  const starts = groups.filter((group) => group.name.toLowerCase().startsWith(letters))
  const words = groups.filter(
    (group) => !group.name.toLowerCase().startsWith(letters) && hasWord(group.name, letters),
  )
  // Last, by what is in it: "paracetamol" finds Panadol.
  const inside = groups.filter(
    (group) =>
      !hasWord(group.name, letters) &&
      group.lines.some((line) => hasWord(line.ingredient ?? '', letters)),
  )
  return [...starts, ...words, ...inside]
}

// A barcode: the line it was taught to, if any.
export function findByBarcode(lines: Medicine[], code: string): Medicine | null {
  const clean = code.trim()
  return lines.find((line) => line.barcodes.some((barcode) => barcode.code === clean)) ?? null
}

// How many single letter changes turn one word into the other.
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1))
      diagonal = above
    }
  }
  return row[b.length]
}

// Voice: the names closest to what was heard, best first. One name when it
// was heard clearly; otherwise up to 3 for the person to choose from.
export function nearestNames(names: string[], heard: string): string[] {
  const said = heard.trim().toLowerCase()
  if (!said) return []
  const scored = names.map((name) => {
    const lower = name.toLowerCase()
    // Compare with the start of the name as long as what was said, so
    // "amoxicillin" finds "Amoxicillin and clavulanic acid" too.
    const front = lower.slice(0, Math.max(said.length, 3))
    const score = Math.min(distance(said, lower), distance(said, front)) / Math.max(said.length, 1)
    return { name, score }
  })
  scored.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
  const close = scored.filter((entry) => entry.score <= 0.5)
  if (close.length === 0) return []
  if (close[0].score === 0 && (close.length === 1 || close[1].score > 0)) return [close[0].name]
  return close.slice(0, 3).map((entry) => entry.name)
}

// ===== 5. Changes, each through the database's function =====
function problemWords(message: string | undefined): string {
  if (message?.includes('Only the admin or the pharmacist')) {
    return 'Only the admin or the pharmacist can do this.'
  }
  if (message?.includes('duplicate key') || message?.includes('medicines_one_per_strength')) {
    return 'That medicine and strength is already on the list.'
  }
  return 'It could not be saved. Check the internet and try again.'
}

export async function addMedicine(
  client: SupabaseClient,
  form: MedicineForm,
): Promise<{ id: number } | { problem: string }> {
  const { data, error } = await client.rpc('add_medicine', {
    med_name: form.name,
    med_strength: form.strength,
    med_unit: form.unit,
    med_per_card: form.per_card,
    med_per_pack: form.per_pack,
    med_kind: form.kind,
  })
  if (error) return { problem: problemWords(error.message) }
  return { id: Number(data) }
}

export async function editMedicine(
  client: SupabaseClient,
  id: number,
  form: MedicineForm,
  active: boolean,
): Promise<string | null> {
  const { error } = await client.rpc('edit_medicine', {
    med_id: id,
    med_name: form.name,
    med_strength: form.strength,
    med_unit: form.unit,
    med_per_card: form.per_card,
    med_per_pack: form.per_pack,
    med_active: active,
    med_kind: form.kind,
  })
  return error ? problemWords(error.message) : null
}

export async function confirmMedicine(client: SupabaseClient, id: number): Promise<string | null> {
  const { error } = await client.rpc('confirm_medicine', { med_id: id })
  return error ? problemWords(error.message) : null
}

export async function teachBarcode(
  client: SupabaseClient,
  id: number,
  code: string,
): Promise<'taught' | 'already_known' | { problem: string }> {
  const { data, error } = await client.rpc('teach_barcode', { med_id: id, barcode: code.trim() })
  if (error) return { problem: problemWords(error.message) }
  return data === 'already_known' ? 'already_known' : 'taught'
}

// The admin and the pharmacist manage the list (the database checks again).
export function canManage(role: string | undefined, canAdmin = false): boolean {
  return canAdmin || role === 'admin' || role === 'pharmacist'
}
