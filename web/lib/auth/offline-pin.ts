/*
 * lib/auth/offline-pin.ts: checking the PIN on this device when there is no
 * internet.
 *
 * Why: request 389 (Anthony, 2026-12-30): "maybe the pin should stay in the
 * computer then... you can also make it harder to break. So in case of the bad
 * network, they can still be doing their sales." The app locks after 15
 * minutes, and the database cannot be asked.
 *
 * How it is hard to break:
 *   - The PIN itself is never kept. What is kept is a mark made from it with
 *     600,000 slow steps, so each guess takes time.
 *   - The mark also needs a key the browser made and will not show to any
 *     code. A copy of the mark alone is of no use.
 *   - 5 wrong tries, and only the internet opens it again. A try is counted
 *     before it is checked, so closing the page saves nobody a try.
 *
 * It is made only after the database has said the PIN is right, and it is
 * gone when the person signs out. Never use it while there is internet: the
 * database's own check comes first, always.
 */
import { boxDrop, boxGet, boxPut } from '../offline/box'

const STEPS = 600_000
export const MOST_TRIES = 5

type Kept = { salt: Uint8Array<ArrayBuffer>; key: CryptoKey; mark: ArrayBuffer; tries: number }
const nameOf = (id: string) => `pin-${id}`

// ===== 1. The mark of one PIN =====
async function slowly(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const typed = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: STEPS },
    typed,
    256,
  )
}

// ===== 2. Keep it, once the database has said the PIN is right =====
export async function rememberPin(id: string, pin: string): Promise<void> {
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    // false: no code can ever read this key, this app's own included.
    const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
      'verify',
    ])
    const mark = await crypto.subtle.sign('HMAC', key, await slowly(pin, salt))
    await boxPut(nameOf(id), { salt, key, mark, tries: 0 } satisfies Kept)
  } catch {
    // Not kept: this device needs the internet to unlock.
  }
}

export const forgetPin = (id: string) => boxDrop(nameOf(id))

// ===== 3. Check it with no internet =====
// 'needs-internet': never used here with internet, or too many wrong tries.
export async function checkPinHere(
  id: string,
  pin: string,
): Promise<'ok' | 'wrong' | 'needs-internet'> {
  const kept = await boxGet<Kept>(nameOf(id))
  if (!kept || kept.tries >= MOST_TRIES) return 'needs-internet'
  const counted = { ...kept, tries: kept.tries + 1 }
  await boxPut(nameOf(id), counted)
  // The count did not stay: without it, there would be no limit.
  if ((await boxGet<Kept>(nameOf(id)))?.tries !== counted.tries) return 'needs-internet'
  try {
    const right = await crypto.subtle.verify(
      'HMAC',
      kept.key,
      kept.mark,
      await slowly(pin, kept.salt),
    )
    if (right) {
      await boxPut(nameOf(id), { ...kept, tries: 0 })
      return 'ok'
    }
  } catch {
    return 'needs-internet'
  }
  return counted.tries >= MOST_TRIES ? 'needs-internet' : 'wrong'
}
