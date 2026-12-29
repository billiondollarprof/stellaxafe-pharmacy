/*
 * lib/nav/back.test.ts: Back goes one step, never further (request 380).
 */
import { describe, expect, it } from 'vitest'
import { oneStepUp } from './back'

describe('one step up', () => {
  it('goes from one medicine to the list it was picked from', () => {
    expect(oneStepUp('/stock/in/', '?medicine=2')).toBe('/stock/in/')
    expect(oneStepUp('/stock/in/', '?big=7')).toBe('/stock/in/')
  })
  it('goes from a form to its list, and keeps the tab', () => {
    expect(oneStepUp('/medicines/', '?tab=supplies&add=1')).toBe('/medicines/?tab=supplies')
    expect(oneStepUp('/medicines/', '?change=4')).toBe('/medicines/')
  })
  it('goes from a screen to the one above it, then Home', () => {
    expect(oneStepUp('/stock/in/', '')).toBe('/stock/')
    expect(oneStepUp('/stock/', '?tab=expiry')).toBe('/')
    expect(oneStepUp('/', '')).toBe('/')
  })
})
