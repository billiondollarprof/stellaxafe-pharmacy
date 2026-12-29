// Tests for the local governments: every state has its right number, 774 in all.
import { expect, it } from 'vitest'
import { localGovernments } from './local-governments'
import { STATES } from './setup'

// The counts in the constitution, in the order of STATES.
const COUNTS = [
  17, 6, 21, 31, 21, 20, 8, 23, 27, 18, 25, 13, 18, 16, 17, 11, 27, 27, 23, 44, 34, 21, 21, 16, 20,
  13, 25, 20, 18, 30, 33, 17, 23, 23, 16, 17, 14,
]

it('has 774, the right number in each state, none twice', () => {
  expect(COUNTS.reduce((a, b) => a + b)).toBe(774)
  STATES.forEach((state, at) => {
    const names = localGovernments(state)
    expect([state, names.length, new Set(names).size]).toEqual([state, COUNTS[at], COUNTS[at]])
  })
})

it('has nothing for a state that is not there', () => {
  expect(localGovernments('')).toEqual([])
})
