/*
 * worker/src/errors.ts: receives the short fault notes the app sends from a
 * staff phone (POST /api/errors) and writes each one to Cloudflare's logs.
 *
 * Why: request 291 (2026-12-07). The app's side is web/lib/errors/report.ts,
 * which lists exactly what a note holds. Cloudflare keeps the logs for 7
 * days (Workers Logs, free plan); .github/workflows/error-reports.yml reads
 * them every day and lists the new faults.
 *
 * The note is cleaned again here, because anybody can send anything to an
 * address on the internet: a note that is too big, from another site, or
 * not in the expected shape is refused, and every piece of text goes through
 * the same cleaning as on the phone.
 *
 * Never: log anything that is not in the note's five fields, store the
 * note anywhere else, or log the sender's address. (This file repeats the
 * phone's small cleaning function on purpose: the Worker and the app are
 * two separate programs and never import from each other.)
 */

// ===== 1. The limits =====
const MAX_BYTES = 4000
// A place in our code, as the phone sends it: /_next/static/...js:line:column
const CODE_PLACE = /^\/_next\/static\/[\w./-]{1,140}\.js:\d{1,7}:\d{1,7}$/
// The app version: a commit id, or "local" on a developer's computer.
const BUILD = /^([0-9a-f]{7,40}|local)$/

// ===== 2. Cleaning (the same rules as web/lib/errors/report.ts) =====
export function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
    .replace(/[A-Za-z0-9_-]{24,}/g, '[id]')
    .replace(/\d[\d\s-]{2,}\d/g, (digits) =>
      digits.replace(/\D/g, '').length >= 4 ? '[n]' : digits,
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

// ===== 3. Receiving a note =====
export async function receiveError(request: Request): Promise<Response> {
  // Only from our own screens: a browser always says which site sent it.
  const origin = request.headers.get('Origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return new Response(null, { status: 403 })
  }
  const text = await request.text()
  if (text.length > MAX_BYTES) return new Response(null, { status: 413 })
  let note: Record<string, unknown>
  try {
    note = JSON.parse(text) as Record<string, unknown>
  } catch {
    return new Response(null, { status: 400 })
  }
  if (!note || typeof note !== 'object' || typeof note.message !== 'string') {
    return new Response(null, { status: 400 })
  }
  const where = Array.isArray(note.where) ? note.where.slice(0, 5) : []
  // One line in Cloudflare's logs, found by its type "client_error".
  console.log(
    JSON.stringify({
      type: 'client_error',
      screen: clean(note.screen, 100).split(/[?#]/)[0],
      message: clean(note.message, 300),
      // Code places and the version have a fixed shape; anything else is dropped.
      where: where.filter((line) => typeof line === 'string' && CODE_PLACE.test(line)),
      build: typeof note.build === 'string' && BUILD.test(note.build) ? note.build : 'unknown',
      browser: clean(note.browser, 40),
    }),
  )
  return new Response(null, { status: 204 })
}
