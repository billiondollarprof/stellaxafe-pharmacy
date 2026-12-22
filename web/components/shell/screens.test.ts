// Tests for the fetch-ahead list: every screen in web/app is either fetched
// ahead or named as not fetched ahead with a reason (request 283a).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NOT_FETCHED_AHEAD, SCREENS_TO_FETCH, WITHOUT_SHELL } from './screens'

// Every folder under web/app that holds a page.tsx, as the address it serves.
function screens(folder: string, address: string): string[] {
  const found: string[] = []
  for (const name of readdirSync(folder)) {
    const path = join(folder, name)
    if (statSync(path).isDirectory()) {
      if (name.startsWith('_') || name.startsWith('(')) continue
      found.push(...screens(path, `${address}${name}/`))
    } else if (name === 'page.tsx') found.push(address)
  }
  return found
}

describe('screens fetched ahead', () => {
  it('names every screen in one list or the other', () => {
    const named = new Set([...SCREENS_TO_FETCH, ...Object.keys(NOT_FETCHED_AHEAD)])
    const missed = screens(join(__dirname, '../../app'), '/').filter((one) => !named.has(one))
    expect(missed).toEqual([])
  })

  it('names only screens that exist', () => {
    const real = new Set(screens(join(__dirname, '../../app'), '/'))
    const ghosts = [...SCREENS_TO_FETCH, ...Object.keys(NOT_FETCHED_AHEAD)].filter(
      (one) => !real.has(one),
    )
    expect(ghosts).toEqual([])
  })
})

describe('screens drawn without the menu', () => {
  it('names exactly the pages that do not use AppShell', () => {
    const app = join(__dirname, '../../app')
    const bare = screens(app, '/').filter(
      (one) => !readFileSync(join(app, one, 'page.tsx'), 'utf8').includes('<AppShell'),
    )
    expect([...WITHOUT_SHELL].sort()).toEqual(bare.sort())
  })
})
