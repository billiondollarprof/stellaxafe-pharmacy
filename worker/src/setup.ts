/*
 * worker/src/setup.ts: hands a setup code to the database.
 *
 * Why: Anthony, 2026-12-22 (request 357): nobody registers on their own.
 * StellaXafe gives each new place a setup code, and the person opening it
 * types that code, alone, before anything else is asked.
 *
 * How it works:
 *   1. /api/setup/code: the code alone. Is it good? Nothing is used up.
 *   2. /api/setup/open: the same code with the person's email, which may then
 *      ask for a sign in code. The setup code is redeemed when they sign in.
 *   3. Both go to the database with this Worker's own secret and the
 *      visitor's address. The database refuses anybody who calls it without
 *      the secret, scrambles the address, and makes a visitor wait 30 minutes
 *      after 3 wrong codes.
 *   4. A wrong code and a used code get the same answer, so guessing teaches
 *      nothing.
 *
 * Never: log the code, the email or the visitor's address. Never answer the
 * database's own words to the screen.
 */

// ===== 1. What this part is given =====
export interface SetupEnv {
  SUPABASE_URL?: string
  SUPABASE_KEY?: string
  // Known only to this Worker and the database's vault ('app_server_secret').
  APP_SERVER_SECRET?: string
}

const no = (status: number, answer: string) => Response.json({ answer }, { status })
const words = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

// ===== 2. Who is asking =====
// A phone on the newer kind of address (IPv6) keeps the first half and
// changes the second half by itself, so only the first half counts.
export function visitorOf(address: string | null): string {
  if (!address) return 'unknown'
  if (!address.includes(':')) return address
  const [before, after = ''] = address.toLowerCase().split('::')
  const start = before.split(':').filter(Boolean)
  const end = after.split(':').filter(Boolean)
  // "::" stands for as many zeros as are missing from the eight parts.
  const zeros = address.includes('::')
    ? Array(Math.max(0, 8 - start.length - end.length)).fill('0')
    : []
  return [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ''))
    .join(':')
}

// ===== 3. The routes: POST /api/setup/code and POST /api/setup/open =====
// Answers ok, no_code (with tries_left), wait (with minutes), has_place,
// has_setup or failed.
export async function openSetup(
  request: Request,
  env: SetupEnv,
  post: typeof fetch = fetch,
): Promise<Response> {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.APP_SERVER_SECRET) return no(503, 'failed')
  const withEmail = new URL(request.url).pathname === '/api/setup/open'

  // Step 1: what was typed.
  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return no(400, 'failed')
  }
  const code = words(body?.code).toUpperCase()
  const email = words(body?.email).toLowerCase()
  if (!code || code.length > 40) return no(400, 'failed')
  if (withEmail && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254)) {
    return no(400, 'failed')
  }

  // Step 2: the database decides. A code of the wrong shape goes there too,
  // so it counts as a wrong try.
  const door = withEmail ? 'open_setup_code' : 'check_setup_code'
  const asked = await post(`${env.SUPABASE_URL}/rest/v1/rpc/${door}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: env.APP_SERVER_SECRET,
      code,
      ...(withEmail ? { person_email: email } : {}),
      visitor: visitorOf(request.headers.get('CF-Connecting-IP')),
    }),
  })
  if (!asked.ok) {
    console.log(`Setup code: the database answered ${asked.status}`)
    return no(502, 'failed')
  }

  // Step 3: one word for the screen, and a number where it helps.
  const said = (await asked.json()) as { answer?: string; tries_left?: number; minutes?: number }
  if (said?.answer === 'ok') return Response.json({ answer: 'ok' })
  if (said?.answer === 'wait') {
    return Response.json({ answer: 'wait', minutes: said.minutes }, { status: 429 })
  }
  if (said?.answer === 'has_place' || said?.answer === 'has_setup') return no(409, said.answer)
  return Response.json({ answer: 'no_code', tries_left: said?.tries_left }, { status: 404 })
}
