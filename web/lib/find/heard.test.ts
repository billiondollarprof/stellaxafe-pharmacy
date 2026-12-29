/*
 * lib/find/heard.test.ts: what the phone hears, and the medicines offered.
 */
import { describe, expect, it } from 'vitest'
import { distance, nearest, searchWords, takeApart } from './heard'

const line = (id: number, name: string, strength: string | null, ingredient?: string) => ({
  id,
  name,
  strength,
  ingredient,
})
const LINES = [
  line(1, 'Amoxicillin', '250 mg'),
  line(2, 'Amoxicillin', '500 mg'),
  line(3, 'Amoxicillin and clavulanic acid', '625 mg'),
  line(4, 'Ampicillin and cloxacillin', '500 mg'),
  line(5, 'Paracetamol', '500 mg'),
  line(6, 'Panadol', '500 mg', 'Paracetamol'),
  line(7, 'Vitamin C', '100 mg'),
  line(8, 'Omeprazole', '20 mg'),
]
const ids = (...heard: string[]) => nearest(LINES, heard).map((one) => one.id)

describe('distance', () => {
  it('counts single letter changes', () => {
    expect(distance('amoxicillin', 'amoxycillin')).toBe(1)
    expect(distance('', 'abc')).toBe(3)
  })
})

describe('takeApart', () => {
  it('keeps the name and the numbers, and drops the other words', () => {
    expect(takeApart('Amoxicillin 500mg capsules')).toEqual({
      name: 'amoxicillin',
      numbers: ['500'],
    })
  })
})

describe('searchWords', () => {
  it('leaves only the name to search for', () => {
    expect(searchWords('Zinnat suspension 125 mg')).toBe('zinnat')
    expect(searchWords('Vitamin C')).toBe('vitamin c')
    expect(searchWords('500')).toBe('500')
  })
})

describe('nearest', () => {
  it('gives one when the name and the strength are clear', () => {
    expect(ids('amoxicillin 500 milligrams')).toEqual([2])
    expect(ids('Omeprazole 20 mg')).toEqual([8])
  })
  it('gives both strengths when only the name was said', () => {
    expect(ids('amoxicillin').slice(0, 2).sort()).toEqual([1, 2])
  })
  it('understands a name the phone split into other words', () => {
    expect(ids('a moxie cillin 250')[0]).toBe(1)
    expect(ids('para set a mol')[0]).toBe(5)
    expect(ids('vitamin see')[0]).toBe(7)
  })
  it('uses the second guess when the first is some other word', () => {
    expect(ids('oh my prince hall', 'omeprazole')[0]).toBe(8)
  })
  it('finds a brand by what is in it, after the names', () => {
    expect(ids('paracetamol')).toEqual([5, 6])
  })
  it('offers nothing rather than something far away', () => {
    expect(ids('good morning madam')).toEqual([])
    expect(ids('')).toEqual([])
    expect(ids('500')).toEqual([])
  })
})
