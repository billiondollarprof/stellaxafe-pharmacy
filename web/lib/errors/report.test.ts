/*
 * lib/errors/report.test.ts: proves an error note carries no personal data
 * (request 291) and keeps only what helps find the fault.
 */
import { describe, expect, it } from 'vitest'
import { browserName, clean, makeNote, whereInCode } from './report'

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

describe('clean', () => {
  it('takes out emails, phone and record numbers, and long ids', () => {
    const text = clean(
      'No row for ada@example.com phone 0803 123 4567 card 12345 token eyJhbGciOiJIUzI1NiIsInR5cCI6',
    )
    expect(text).not.toMatch(/ada|example|0803|4567|12345|eyJ/)
    expect(text).toContain('[email]')
    expect(text).toContain('[n]')
    expect(text).toContain('[id]')
  })

  it('keeps short numbers, which are not personal', () => {
    expect(clean('Cannot read properties of undefined (reading 0) at line 12')).toBe(
      'Cannot read properties of undefined (reading 0) at line 12',
    )
  })

  it('cuts long text short', () => {
    expect(clean('word '.repeat(200)).length).toBeLessThanOrEqual(300)
  })
})

describe('whereInCode', () => {
  it('keeps only our own file and line, without the address', () => {
    const stack = [
      'TypeError: x is undefined',
      '    at a (https://rhemamedical.app/_next/static/chunks/app/patients/page-abc.js:1:2345)',
      '    at b (https://evil.example/thing.js:9:9)',
      '    at c (https://rhemamedical.app/_next/static/chunks/main-def.js:4:56)',
    ].join('\n')
    expect(whereInCode(stack)).toEqual([
      '/_next/static/chunks/app/patients/page-abc.js:1:2345',
      '/_next/static/chunks/main-def.js:4:56',
    ])
  })
})

describe('makeNote', () => {
  it('sends the screen path only, never the record in the address', () => {
    const note = makeNote(new TypeError('boom'), '/patients/record/?p=4821#notes', 'abc', ANDROID)
    expect(note.screen).toBe('/patients/record/')
    expect(note.message).toBe('TypeError: boom')
    expect(note.browser).toBe('Chrome Android')
  })

  it('handles something thrown that is not an Error', () => {
    expect(makeNote({ odd: true }, '/', 'abc', ANDROID).message).toBe('Unknown error')
  })
})

describe('browserName', () => {
  it('names an iPhone Safari', () => {
    expect(
      browserName(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1',
      ),
    ).toBe('Safari iPhone')
  })
})
