/*
 * lib/find/barcode.test.ts: one pack gives one code, however it is read.
 */
import { describe, expect, it } from 'vitest'
import { checksOut, cleanCode } from './barcode'

describe('checksOut', () => {
  it('knows a real product number from one with a wrong number in it', () => {
    expect(checksOut('4006381333931')).toBe(true)
    expect(checksOut('4006381333932')).toBe(false)
    expect(checksOut('96385074')).toBe(true)
    expect(checksOut('12345')).toBe(false)
  })
})

describe('cleanCode', () => {
  it('gives 12, 13 and 14 numbers of one product the same code', () => {
    expect(cleanCode('036000291452')).toBe('0036000291452')
    expect(cleanCode('0036000291452')).toBe('0036000291452')
    expect(cleanCode('00036000291452')).toBe('0036000291452')
  })
  it('keeps only the product from a square code, not the batch or the date', () => {
    const one = '0104006381333931' + '17280630' + '10ABC1'
    const next = '0104006381333931' + '17290131' + '10XYZ9'
    expect(cleanCode(one)).toBe('4006381333931')
    expect(cleanCode(next)).toBe('4006381333931')
    expect(cleanCode(`]d2${one}`)).toBe('4006381333931')
    expect(cleanCode(`\u001d${one}`)).toBe('4006381333931')
    expect(cleanCode('(01)04006381333931(17)280630')).toBe('4006381333931')
  })
  it('keeps a carton apart from the pack inside it', () => {
    expect(cleanCode('14006381333938')).toBe('14006381333938')
  })
  it('keeps a shop code as it is, and refuses what the list cannot hold', () => {
    expect(cleanCode(' AB-1234 ')).toBe('AB-1234')
    expect(cleanCode('https://example.com/x')).toBeNull()
    expect(cleanCode('12')).toBeNull()
  })
})
