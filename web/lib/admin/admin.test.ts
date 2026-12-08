/*
 * lib/admin/admin.test.ts: proves the activity line words. An entry saved
 * with no network keeps when it was saved on the device and when it was
 * uploaded, in the whole line when tapped open; and the "Last seen" words.
 */
import { describe, expect, it } from 'vitest'
import {
  agoWords,
  deviceNote,
  fullLineWords,
  lineWords,
  loadLatestStretches,
  type LogRow,
} from './admin'

// A made up line; each test changes only what it is about.
function line(change: Partial<LogRow>): LogRow {
  return {
    id: 1,
    happened_at: '2026-12-08T09:41:00Z',
    actor_id: null,
    action: 'insert',
    table_name: 'staff_invites',
    record_id: '7',
    changed_fields: null,
    ...change,
  }
}

describe('lineWords', () => {
  it('names the thing changed and the fields, never a person', () => {
    expect(
      lineWords(line({ table_name: 'staff', action: 'update', changed_fields: ['role'] })),
    ).toBe('Updated a staff member: role')
  })

  it('leaves an entry saved at once as it was', () => {
    expect(lineWords(line({}))).toBe('Added an invitation')
  })

  it('keeps the line plain when it was saved with no network', () => {
    expect(lineWords(line({ saved_on_device_at: '2026-12-08T09:02:00Z' }))).toBe(
      'Added an invitation',
    )
  })

  it('puts both times at the end of the whole line', () => {
    expect(fullLineWords(line({ saved_on_device_at: '2026-12-08T09:02:00Z' }))).toBe(
      'Added an invitation. Saved on the device at 10:02 with no network. Uploaded at 10:41.',
    )
    expect(fullLineWords(line({}))).toBe('Added an invitation')
  })

  it('puts both times in the note, on the Nigerian clock', () => {
    expect(deviceNote(line({}))).toBeNull()
    expect(deviceNote(line({ saved_on_device_at: '2026-12-08T09:02:00Z' }))).toBe(
      'Saved on the device at 10:02 with no network. Uploaded at 10:41.',
    )
    expect(deviceNote(line({ saved_on_device_at: '2026-12-07T20:15:00Z' }))).toBe(
      'Saved on the device at Mon 7 Dec, 21:15 with no network. Uploaded at 10:41.',
    )
  })
})

describe('agoWords', () => {
  const now = new Date('2026-12-08T12:00:00Z').getTime()
  const before = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
  it.each([
    [0.2, '1 min ago'],
    [1, '1 min ago'],
    [5, '5 mins ago'],
    [59, '59 mins ago'],
    [60, '1 hr ago'],
    [181, '3 hrs, 1 min ago'],
    [22 * 60 + 30, '22 hrs, 30 mins ago'],
    [24 * 60 + 45, '1 day ago'],
    [3 * 1440 + 2 * 60 + 33, '3 days, 2 hrs ago'],
    [7 * 1440 + 600, '1 week ago'],
    [20 * 1440, '2 weeks ago'],
    [31 * 1440, '1 month ago'],
    [200 * 1440, '6 months ago'],
    [400 * 1440, '1 year ago'],
    [800 * 1440, '2 years ago'],
  ])('%s minutes reads "%s"', (minutes, words) => {
    expect(agoWords(before(minutes), now)).toBe(words)
  })
})

describe('loadLatestStretches', () => {
  // A made up database: the newest 600 stretches are all Ada's; Bisi's last
  // stretch is older, and Chidi never signed in.
  const ada = {
    staff_id: 'ada',
    started_at: '2026-12-08T09:00:00Z',
    last_seen_at: '2026-12-08T09:30:00Z',
    ended_at: null,
  }
  const bisi = {
    staff_id: 'bisi',
    started_at: '2026-12-03T09:00:00Z',
    last_seen_at: '2026-12-03T11:00:00Z',
    ended_at: '2026-12-03T11:00:00Z',
  }
  function fakeClient() {
    return {
      from: () => {
        let who: string | null = null
        const chain = {
          select: () => chain,
          order: () => chain,
          eq: (_column: string, id: string) => {
            who = id
            return chain
          },
          limit: async () => ({
            data: who === null ? Array(600).fill(ada) : who === 'bisi' ? [bisi] : [],
            error: null,
          }),
        }
        return chain
      },
    } as unknown as Parameters<typeof loadLatestStretches>[0]
  }

  it('finds a person whose last stretch is older than the newest 600', async () => {
    const found = await loadLatestStretches(fakeClient(), ['ada', 'bisi', 'chidi'])
    expect(found.ada).toEqual(ada)
    expect(found.bisi).toEqual(bisi)
    expect(found.chidi).toBeUndefined()
  })
})
