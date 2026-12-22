// Tests for the setup code route. Run with `npm run check:tests`.
// Supabase is pretend: `post` records what would be sent.
import { describe, expect, it } from 'vitest'
import { openSetup } from './setup'

const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'public', APP_SERVER_SECRET: 'shh' }
const GOOD = { code: ' sx-aaaa-bbbb ', name: ' Chioma Eze ', email: ' Chioma@Example.com ' }

function ask(body: unknown) {
  return new Request('https://pharmacy.stellaxafe.com/api/setup/open', {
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
  it('passes a tidy code, name, email, visitor and the secret to the database', async () => {
    const { post, calls } = pretend('ok')
    const response = await openSetup(ask(GOOD), ENV, post)
    expect(response.status).toBe(200)
    expect(calls[0].url).toBe('https://db.test/rest/v1/rpc/open_setup_code')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      secret: 'shh',
      code: 'SX-AAAA-BBBB',
      person_email: 'chioma@example.com',
      person_name: 'Chioma Eze',
      visitor: '192.0.2.1',
    })
  })

  it('gives a wrong code and a used code the same answer', async () => {
    const wrong = await openSetup(ask(GOOD), ENV, pretend('not_right').post)
    const used = await openSetup(ask(GOOD), ENV, pretend('used').post)
    expect([wrong.status, await wrong.text()]).toEqual([used.status, await used.text()])
    expect(wrong.status).toBe(404)
  })

  it('says wait and has_place in their own words', async () => {
    expect((await openSetup(ask(GOOD), ENV, pretend('wait').post)).status).toBe(429)
    expect((await openSetup(ask(GOOD), ENV, pretend('has_place').post)).status).toBe(409)
  })

  it('asks nothing for a bad email, no name, or broken words', async () => {
    const { post, calls } = pretend('ok')
    for (const bad of [{ ...GOOD, email: 'x' }, { ...GOOD, name: ' ' }, null, 'not json'])
      expect((await openSetup(ask(bad), ENV, post)).status).toBe(400)
    expect(calls).toHaveLength(0)
  })

  it('never shows the database fault, and is off without its secret', async () => {
    const fault = await openSetup(ask(GOOD), ENV, pretend({ message: 'secret words' }, 403).post)
    expect(fault.status).toBe(502)
    expect(await fault.text()).not.toContain('secret words')
    const off = await openSetup(ask(GOOD), { ...ENV, APP_SERVER_SECRET: '' }, pretend('ok').post)
    expect(off.status).toBe(503)
  })
})
