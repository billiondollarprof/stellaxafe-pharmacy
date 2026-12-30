// The customer's screen's key (request 374). The same key and letters are in
// supabase/tests/014_customer_screens.sql: the two must always agree.
import { describe, expect, it } from 'vitest'
import { codeOf, newKey, tidyScreenCode } from './key'

describe('the key', () => {
  it('gives the same 6 letters as the database', async () => {
    expect(await codeOf('ab'.repeat(32))).toBe('9U3VMT')
  })
  it('is 64 letters and numbers, and never the same twice', () => {
    expect(newKey()).toMatch(/^[0-9a-f]{64}$/)
    expect(newKey()).not.toBe(newKey())
  })
  it('is typed with spaces or small letters', () => {
    expect(tidyScreenCode(' 9u3-vmt9 ')).toBe('9U3VMT')
  })
})
