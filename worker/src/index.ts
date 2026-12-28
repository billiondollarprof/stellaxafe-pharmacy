/*
 * worker/src/index.ts: the one Cloudflare Worker behind amaraMED.
 *
 * Why: the screens are plain files, so anything that needs a server runs
 * here. Cloudflare sends every /api/ address to this code first; every
 * other address is served straight from the built files in web/out. Copied
 * from the Rhema app, keeping only what the pharmacy uses today.
 *
 * Never: put a secret in this file. Keys arrive in `env`, set with
 * `wrangler secret put` or from GitHub Actions. Never log a customer's
 * details or a key.
 */
import { receiveError } from './errors'
import { emailInvite, type InvitesEnv } from './invites'
import { openSetup, type SetupEnv } from './setup'

// ===== 1. What the Worker is given by Cloudflare =====
export interface Env extends InvitesEnv, SetupEnv {
  // The built screens (web/out), served as static files.
  ASSETS: Fetcher
}

// ===== 2. Routes =====
export async function handleApi(request: Request, env: Partial<Env> = {}): Promise<Response> {
  const url = new URL(request.url)

  // Health check, used by the holding screen and the smoke test. It says
  // only that the Worker is up, nothing more.
  if (url.pathname === '/api/health') {
    return Response.json({ ok: true })
  }

  // The right time, from the internet, not the phone's own clock. Devices
  // set their clock against this. Never cached.
  if (url.pathname === '/api/time') {
    return Response.json({ now: Date.now() }, { headers: { 'Cache-Control': 'no-store' } })
  }

  // Fault notes from the staff phones: see errors.ts.
  if (url.pathname === '/api/errors' && request.method === 'POST') {
    return receiveError(request)
  }

  // Invitation emails: see invites.ts.
  if (url.pathname === '/api/invites/email' && request.method === 'POST') {
    return emailInvite(request, env)
  }

  // Setup codes, before sign in: see setup.ts.
  const setup = url.pathname === '/api/setup/code' || url.pathname === '/api/setup/open'
  if (setup && request.method === 'POST') {
    return openSetup(request, env)
  }

  return Response.json({ error: 'Not found' }, { status: 404 })
}

// ===== 3. Entry point =====
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    // A private tool: nothing it answers may be indexed. The screens get the
    // same header from web/public/_headers.
    const response = url.pathname.startsWith('/api/')
      ? await handleApi(request, env)
      : await env.ASSETS.fetch(request)
    const answered = new Response(response.body, response)
    answered.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet')
    // The /api answers get the same basic protections as the screens:
    // never treated as another type, never shown in a frame.
    answered.headers.set('X-Content-Type-Options', 'nosniff')
    answered.headers.set('X-Frame-Options', 'DENY')
    return answered
  },
}
