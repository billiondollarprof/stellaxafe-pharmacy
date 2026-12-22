// Tests that the screen and the database agree on what each kind of place
// has. The database list is read from its migration.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hasPart, KINDS, type Part } from './kinds'

const sql = readFileSync(
  join(__dirname, '../../../supabase/migrations/20261222120000_place_setup.sql'),
  'utf8',
)

describe('what each kind of place has', () => {
  it.each(['medicines', 'laboratory', 'doctors', 'wards'] as Part[])(
    'matches the database for %s',
    (part) => {
      const line =
        sql.match(new RegExp(`when '${part}'\\s+then place (?:in|=) ([^\\n]+)`))?.[1] ?? ''
      const inDatabase = [...line.matchAll(/'(\w+)'/g)].map((found) => found[1]).sort()
      const onScreen = KINDS.filter((one) => hasPart(one.key, part)).map((one) => one.key)
      expect(inDatabase.length).toBeGreaterThan(0)
      expect(onScreen.sort()).toEqual(inDatabase)
    },
  )

  it('gives an unknown kind nothing', () => {
    expect(hasPart(undefined, 'medicines')).toBe(false)
    expect(hasPart('shop', 'medicines')).toBe(false)
  })
})
