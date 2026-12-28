// Tests for the setup code box: any way of typing it gives the same code.
import { describe, expect, it } from 'vitest'
import { answerWords, codeLooksWhole, STATES, tidyCode } from './setup'

describe('tidyCode', () => {
  it.each(['SX-AB23-CD45', 'sxab23cd45', ' sx ab23 cd45 ', 'AB23CD45', 'SX-AB23-CD45-EXTRA'])(
    'reads %s',
    (typed) => expect(tidyCode(typed)).toBe('SX-AB23-CD45'),
  )

  it('gives the same code typed one letter at a time', () => {
    let box = ''
    for (const letter of 'sxab23cd45') box = tidyCode(box + letter)
    expect(box).toBe('SX-AB23-CD45')
  })

  it('lets every letter be rubbed out', () => {
    let box = 'SX-AB23-CD45'
    for (let i = 0; i < 12; i++) box = tidyCode(box.slice(0, -1))
    expect(box).toBe('')
  })

  it('knows a whole code from half of one', () => {
    expect(codeLooksWhole('SX-AB23-CD45')).toBe(true)
    expect(codeLooksWhole('SX-AB23')).toBe(false)
  })
})

it('lists 36 states and Abuja, each once', () => {
  expect(new Set(STATES).size).toBe(37)
})

describe('answerWords', () => {
  it('says nothing when it worked', () => expect(answerWords({ answer: 'ok' })).toBeNull())

  it.each([
    [{ answer: 'no_code', tries_left: 2 }, 'You have 2 more tries.'],
    [{ answer: 'no_code', tries_left: 1 }, 'You have 1 more try.'],
    [{ answer: 'wait', minutes: 1 }, 'Wait 1 minute,'],
    [{ answer: 'wait' }, 'Wait 30 minutes,'],
    [{}, 'Check the internet'],
  ])('reads %o', (answer, says) => expect(answerWords(answer)).toContain(says))
})
