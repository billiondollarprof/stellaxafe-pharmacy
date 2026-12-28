/*
 * lib/auth/links.ts: what to tell somebody whose emailed sign in link did not
 * sign them in.
 *
 * Why: a link works once. Holding it down to copy it can open a small preview
 * on a phone or iPad, and that uses it up. Supabase then sends the person here
 * with the reason after the # in the address, and the page used to ignore it
 * (Anthony, 2026-12-29).
 *
 * Never: show Supabase's own words, or whether an email has an account.
 */

export const LINK_USED =
  'That link was already used or is too old. Ask for a new one and tap it once. Holding it down to copy it can use it up.'
export const LINK_FAILED = 'That link did not sign you in. Ask for a new one.'

// The words for a link that came back with an error, or null when it did not.
export function usedLinkWords(hash: string): string | null {
  const parts = new URLSearchParams(hash.replace(/^#/, ''))
  if (!parts.has('error') && !parts.has('error_code')) return null
  return parts.get('error_code') === 'otp_expired' ? LINK_USED : LINK_FAILED
}
