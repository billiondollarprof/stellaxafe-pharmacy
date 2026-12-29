/*
 * lib/medicines/medicines.test.ts: the medicine list's own rules, checked
 * without a database: grouping strengths under one name, search, barcodes,
 * and the nearest names that voice offers.
 */
import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  distance,
  findByBarcode,
  findGroups,
  groupMedicines,
  lineState,
  lineWords,
  loadMedicines,
  nearestNames,
  type Medicine,
} from './medicines'

function line(over: Partial<Medicine>): Medicine {
  return {
    id: 1,
    name: 'Amoxicillin',
    strength: '500 mg',
    unit: 'capsule',
    kind: 'medicine',
    per_card: null,
    per_pack: null,
    status: 'standard',
    source: 'pharmacy',
    is_active: true,
    added_by: null,
    confirmed_at: null,
    barcodes: [],
    ...over,
  }
}

describe('groupMedicines', () => {
  it('puts every strength of one name under one menu, A to Z', () => {
    const groups = groupMedicines([
      line({ id: 1, name: 'Paracetamol', strength: '500 mg' }),
      line({ id: 2, name: 'Amoxicillin', strength: '250 mg' }),
      line({ id: 3, name: 'amoxicillin ', strength: '500 mg' }),
    ])
    expect(groups.map((group) => group.name)).toEqual(['Amoxicillin', 'Paracetamol'])
    expect(groups[0].lines.map((each) => each.id)).toEqual([2, 3])
  })
})

describe('findGroups', () => {
  const groups = groupMedicines([
    line({ id: 1, name: 'Amoxicillin' }),
    line({ id: 2, name: 'Amoxicillin and clavulanic acid' }),
    line({ id: 3, name: 'Ampicillin and cloxacillin' }),
    line({ id: 4, name: 'Paracetamol' }),
  ])
  it('finds names by their first letters', () => {
    expect(findGroups(groups, 'amo').map((group) => group.name)).toEqual([
      'Amoxicillin',
      'Amoxicillin and clavulanic acid',
    ])
  })
  it('also finds a later word, after the names that start with it', () => {
    expect(findGroups(groups, 'clo').map((group) => group.name)).toEqual([
      'Ampicillin and cloxacillin',
    ])
  })
  it('finds a brand by what is in it, last', () => {
    const brands = groupMedicines([
      line({ id: 1, name: 'Panadol', ingredient: 'Paracetamol' }),
      line({ id: 2, name: 'Paracetamol' }),
    ])
    expect(findGroups(brands, 'para').map((group) => group.name)).toEqual([
      'Paracetamol',
      'Panadol',
    ])
  })
  it('shows everything when nothing is typed', () => {
    expect(findGroups(groups, '  ')).toHaveLength(4)
  })
})

describe('loadMedicines', () => {
  it('reads past the first 1,000 rows', async () => {
    const rows = Array.from({ length: 1278 }, (_, id) => line({ id }))
    const query = {
      select: () => query,
      order: () => query,
      range: async (from: number, to: number) => ({
        data: rows.slice(from, to + 1),
        error: null,
      }),
    }
    const client = { from: () => query } as unknown as SupabaseClient
    expect(await loadMedicines(client)).toHaveLength(1278)
  })
})

describe('findByBarcode', () => {
  it('finds the line a barcode was taught to', () => {
    const lines = [line({ id: 7, barcodes: [{ code: '6151100000123' }] })]
    expect(findByBarcode(lines, ' 6151100000123 ')?.id).toBe(7)
    expect(findByBarcode(lines, '999')).toBeNull()
  })
})

describe('words on a line', () => {
  it('says strength, unit and the pack sizes that are known', () => {
    expect(lineWords(line({ per_card: 10, per_pack: 100 }))).toBe(
      '500 mg · capsule · 10 a card · 100 a pack',
    )
    expect(lineWords(line({ strength: null, unit: 'bottle' }))).toBe('No strength · bottle')
  })
  it('marks lines that are off, pending, or from the starter list unchecked', () => {
    expect(lineState(line({ is_active: false }))).toBe('off')
    expect(lineState(line({ status: 'pending' }))).toBe('pending')
    expect(lineState(line({ source: 'starter' }))).toBe('unchecked')
    expect(lineState(line({ source: 'starter', confirmed_at: '2026-12-08' }))).toBeNull()
  })
})

describe('nearestNames (voice)', () => {
  const names = ['Amoxicillin', 'Ampicillin and cloxacillin', 'Paracetamol', 'Metronidazole']
  it('gives one name when it was heard clearly', () => {
    expect(nearestNames(names, 'paracetamol')).toEqual(['Paracetamol'])
  })
  it('gives up to 3 close names when it was heard badly', () => {
    const found = nearestNames(names, 'amoxycilin')
    expect(found[0]).toBe('Amoxicillin')
    expect(found.length).toBeLessThanOrEqual(3)
  })
  it('gives nothing when nothing is close', () => {
    expect(nearestNames(names, 'zzzz')).toEqual([])
  })
  it('counts letter changes', () => {
    expect(distance('kitten', 'sitting')).toBe(3)
  })
})
