// Tests for the setup code routes. Run with `npm run check:tests`.
// Supabase is pretend: `post` records what would be sent.
import { describe, expect, it } from 'vitest'
import { openSetup, visitorOf } from './setup'

const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'public', APP_SERVER_SECRET: 'shh' }
const GOOD = { code: ' sx-aaaa-bbbb ', email: ' Chioma@Example.com ' }

function ask(body: unknown, route = 'open') {
  return new Request(`https://pharmacy.stellaxafe.com/api/setup/${route}`, {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '192.0.2.1' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function pretend(answer: unknown, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = []
  const post = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return Response.json(answer, { status })
  }) as typeof fetch
  return { post, calls }
}

describe('openSetup', () => {
  it('looks at the code alone, with no email', async () => {
    const { post, calls } = pretend({ answer: 'ok' })
    expect((await openSetup(ask({ code: 'sx-aaaa-bbbb' }, 'code'), ENV, post)).status).toBe(200)
    expect(calls[0].url).toBe('https://db.test/rest/v1/rpc/check_setup_code')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      secret: 'shh',
      code: 'SX-AAAA-BBBB',
      visitor: '192.0.2.1',
    })
  })

  it('passes a tidy code and email, the visitor and the secret to the database', async () => {
    const { post, calls } = pretend({ answer: 'ok' })
    expect((await openSetup(ask(GOOD), ENV, post)).status).toBe(200)
    expect(calls[0].url).toBe('https://db.test/rest/v1/rpc/open_setup_code')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      secret: 'shh',
      code: 'SX-AAAA-BBBB',
      person_email: 'chioma@example.com',
      visitor: '192.0.2.1',
    })
  })

  it('says how many tries are left, and how long to wait', async () => {
    const wrong = await openSetup(
      ask(GOOD, 'code'),
      ENV,
      pretend({ answer: 'not_right', tries_left: 2 }).post,
    )
    expect([wrong.status, await wrong.json()]).toEqual([404, { answer: 'no_code', tries_left: 2 }])
    const wait = await openSetup(ask(GOOD), ENV, pretend({ answer: 'wait', minutes: 30 }).post)
    expect([wait.status, await wait.json()]).toEqual([429, { answer: 'wait', minutes: 30 }])
  })

  it('says has_place and has_setup in their own words', async () => {
    for (const answer of ['has_place', 'has_setup']) {
      const said = await openSetup(ask(GOOD), ENV, pretend({ answer }).post)
      expect([said.status, await said.json()]).toEqual([409, { answer }])
    }
  })

  it('asks nothing for a bad email, no code, or broken words', async () => {
    const { post, calls } = pretend({ answer: 'ok' })
    for (const bad of [{ ...GOOD, email: 'x' }, { ...GOOD, code: ' ' }, null, 'not json'])
      expect((await openSetup(ask(bad), ENV, post)).status).toBe(400)
    expect(calls).toHaveLength(0)
  })

  it('never shows the database fault, and is off without its secret', async () => {
    const fault = await openSetup(ask(GOOD), ENV, pretend({ message: 'secret words' }, 403).post)
    expect(fault.status).toBe(502)
    expect(await fault.text()).not.toContain('secret words')
    const off = await openSetup(ask(GOOD), { ...ENV, APP_SERVER_SECRET: '' }, pretend({}).post)
    expect(off.status).toBe(503)
  })
})

describe('visitorOf', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2'],
    ['2001:0DB8:1:2::9', '2001:db8:1:2'],
    ['2001:db8::9', '2001:db8:0:0'],
    [null, 'unknown'],
  ])('reads %s as %s', (address, visitor) => expect(visitorOf(address)).toBe(visitor))
})
