/*
 * lib/screen/key.ts: the customer's screen's own secret key, and the 6 letters
 * and numbers it shows until somebody connects it.
 *
 * Why: request 374. A tablet or a TV on the counter has nobody signed in. Its
 * key is what lets it see its own till's sale and nothing else. The database
 * works out the same 6 from the key (private.screen_code).
 *
 * Never: show the key, or send it anywhere but to the database.
 */

// No 0, 1, I or O, which look alike.
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const PLACE = 'amaramed-customer-screen'

// ===== 1. A new key: 32 random bytes, written as 64 letters and numbers =====
export function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return [...bytes].map((one) => one.toString(16).padStart(2, '0')).join('')
}

// ===== 2. Its 6 letters and numbers =====
export async function codeOf(key: string): Promise<string> {
  const print = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return [...new Uint8Array(print).slice(0, 6)].map((one) => LETTERS[one % 32]).join('')
}

// What somebody typed, tidied: "9u3 vmt" is 9U3VMT.
export const tidyScreenCode = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)

// ===== 3. Kept on the screen, so it stays connected after a restart =====
export function keptKey(): string {
  try {
    const kept = localStorage.getItem(PLACE)
    if (kept && /^[0-9a-f]{64}$/.test(kept)) return kept
  } catch {
    // Nothing is kept on this device: a new key each time it opens.
  }
  return freshKey()
}
export function freshKey(): string {
  const key = newKey()
  try {
    localStorage.setItem(PLACE, key)
  } catch {
    // As above.
  }
  return key
}
