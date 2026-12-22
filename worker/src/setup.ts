/*
 * worker/src/setup.ts: hands a setup code to the database.
 *
 * Why: Anthony, 2026-12-22 (request 357): nobody registers on their own.
 * StellaXafe gives each new place a setup code, and the person opening it
 * types that code before they can even get a sign in code by email.
 *
 * How it works:
 *   1. The setup screen sends the code, the person's name and their email.
 *   2. We pass them to the database (open_setup_code) with this Worker's own
 *      secret and the visitor's address. The database refuses anybody who
 *      calls it without the secret, scrambles the address, and stops a
 *      visitor after 10 wrong tries in an hour.
 *   3. The screen gets one word back. A wrong code and a code somebody else
 *      used get the same answer, so guessing teaches nothing.
 *
 * Never: log the code, the name, the email or the visitor's address. Never
 * answer the database's own words to the screen.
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

// ===== 2. The route: POST /api/setup/open =====
// Answers ok, no_code, has_place, wait, or failed.
export async function openSetup(
  request: Request,
  env: SetupEnv,
  post: typeof fetch = fetch,
): Promise<Response> {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.APP_SERVER_SECRET) return no(503, 'failed')

  // Step 1: what was typed.
  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return no(400, 'failed')
  }
  const code = words(body?.code).toUpperCase()
  const name = words(body?.name)
  const email = words(body?.email).toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return no(400, 'failed')
  if (name.length < 2 || name.length > 120 || code.length > 40) return no(400, 'failed')

  // Step 2: the database decides. A code of the wrong shape goes there too,
  // so it counts as a wrong try.
  const asked = await post(`${env.SUPABASE_URL}/rest/v1/rpc/open_setup_code`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: env.APP_SERVER_SECRET,
      code,
      person_email: email,
      person_name: name,
      visitor: request.headers.get('CF-Connecting-IP') ?? 'unknown',
    }),
  })
  if (!asked.ok) {
    console.log(`Setup code: the database answered ${asked.status}`)
    return no(502, 'failed')
  }

  // Step 3: one word for the screen.
  const answer = (await asked.json()) as string
  if (answer === 'ok') return Response.json({ answer: 'ok' })
  if (answer === 'wait') return no(429, 'wait')
  if (answer === 'has_place') return no(409, 'has_place')
  return no(404, 'no_code')
}
