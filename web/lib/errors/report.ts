/*
 * lib/errors/report.ts: when the app breaks on a staff phone, send a short
 * note about the fault to our own Worker (/api/errors).
 *
 * Why: request 291 (Anthony, 2026-12-07: "go on with the error report").
 * Until now we only knew about a fault if a nurse told us. With this, the
 * Worker writes each note to Cloudflare's logs, and a daily GitHub check
 * (.github/workflows/error-reports.yml) lists the new ones for an agent to fix.
 *
 * What a note holds, and nothing more:
 *   - the screen (the address path only: no ?, no #, so no record numbers)
 *   - the error's own words, cleaned (see clean())
 *   - up to 5 lines of where in our code it failed (file and line)
 *   - the app version, and the phone's browser in two words
 *
 * Never: send what is typed or shown on the screen, a name, a phone number,
 * an email address, a record number, or a sign in token. Nigeria Data
 * Protection Act 2023: the hospital must be able to say exactly what leaves
 * the phone, and this header is that list. The Worker cleans it again.
 */

// ===== 1. The limits =====
// At most this many notes per page load, so one fault in a loop cannot
// flood the logs.
const MAX_PER_PAGE = 5
const MAX_MESSAGE = 300
const MAX_STACK_LINES = 5

// ===== 2. Cleaning a piece of text =====
// Takes out anything that could point to a person, then cuts it short:
//   - email addresses become [email]
//   - long letter and number strings (tokens, keys, ids) become [id]
//   - runs of 4 or more digits (phones, record and card numbers) become [n]
export function clean(text: string, max = MAX_MESSAGE): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
    .replace(/[A-Za-z0-9_-]{24,}/g, '[id]')
    .replace(/\d[\d\s-]{2,}\d/g, (digits) =>
      digits.replace(/\D/g, '').length >= 4 ? '[n]' : digits,
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

// ===== 3. Where in our code it failed =====
// Keeps only lines that name one of the app's own files, as "file:line:col",
// with the web address taken off. Anything else in the stack is dropped.
export function whereInCode(stack: string | undefined): string[] {
  if (!stack) return []
  const lines: string[] = []
  for (const line of stack.split('\n')) {
    const found = line.match(/\/_next\/static\/[\w./-]+?\.js:\d+:\d+/)
    if (found) lines.push(found[0])
    if (lines.length === MAX_STACK_LINES) break
  }
  return lines
}

// ===== 4. The phone's browser in two words =====
export function browserName(userAgent: string): string {
  const system = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/.test(userAgent)
      ? 'iPhone'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS/.test(userAgent)
          ? 'Mac'
          : 'Other'
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /SamsungBrowser/.test(userAgent)
      ? 'Samsung'
      : /OPR\/|Opera/.test(userAgent)
        ? 'Opera'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : /Firefox\//.test(userAgent)
              ? 'Firefox'
              : 'Other'
  return `${browser} ${system}`
}

// ===== 5. The note itself =====
export type ErrorNote = {
  screen: string
  message: string
  where: string[]
  build: string
  browser: string
}

export function makeNote(
  error: unknown,
  screen: string,
  build: string,
  userAgent: string,
): ErrorNote {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : 'Unknown error'
  return {
    // The path only: a screen name like /patients/record/, never ?p=...
    screen: clean(screen.split(/[?#]/)[0], 100),
    message: clean(message),
    where: error instanceof Error ? whereInCode(error.stack) : [],
    // A commit id or "local": a fixed shape, so it is checked, not cleaned.
    build: /^([0-9a-f]{7,40}|local)$/.test(build) ? build : 'unknown',
    browser: browserName(userAgent),
  }
}

// ===== 6. Sending it =====
// Each different fault is sent once per page load, and never more than
// MAX_PER_PAGE in all. A note that cannot be sent is simply dropped: the
// report must never become a fault of its own.
const sent = new Set<string>()
export function reportError(error: unknown): void {
  try {
    if (typeof window === 'undefined' || sent.size >= MAX_PER_PAGE) return
    const note = makeNote(
      error,
      window.location.pathname,
      process.env.NEXT_PUBLIC_BUILD_ID ?? 'local',
      navigator.userAgent,
    )
    const key = `${note.screen}|${note.message}`
    if (sent.has(key)) return
    sent.add(key)
    void fetch('/api/errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(note),
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Nothing: see the note above section 6.
  }
}
