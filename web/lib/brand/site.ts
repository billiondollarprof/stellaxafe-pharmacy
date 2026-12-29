/*
 * lib/brand/site.ts: is this the testing site?
 *
 * Why: the testing copy (amaramed-testing.stellaxafe.com) should not push
 * anybody to install it. The address decides, not a build setting, so a
 * testing build moved to another address would still behave as the live one.
 *
 * Never: treat the live address as testing.
 */
export function onTestingSite(): boolean {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return (
    host.startsWith('amaramed-testing.') ||
    // Testing's first address, still open (2026-12-29).
    host.startsWith('pharmacy-testing.') ||
    host === 'localhost' ||
    host === '127.0.0.1'
  )
}
