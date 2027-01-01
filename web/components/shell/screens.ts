/*
 * components/shell/screens.ts: the list of screens the app fetches ahead.
 *
 * Why: copied from the Rhema app ("sometimes it appears as though the new
 * page is loading"): every screen's code is fetched once while the phone
 * is idle, so the first tap opens it at once. screens.test.ts fails when a
 * new screen is in neither list, so none is missed.
 *
 * Never: leave a new screen out of both lists. Put it in SCREENS_TO_FETCH,
 * or in NOT_FETCHED_AHEAD with the reason.
 */

// ===== 1. Fetched ahead while the phone is idle =====
export const SCREENS_TO_FETCH = [
  '/',
  '/sell/',
  '/history/',
  '/returns/',
  '/medicines/',
  '/stock/',
  '/stock/in/',
  '/stock/count/',
  '/admin/',
]

// ===== 2. Not fetched ahead, on purpose =====
// Each one opens before the app is in use, or is opened by a full page load.
export const NOT_FETCHED_AHEAD: Record<string, string> = {
  '/sign-in/': 'opens before sign in, so nothing is idle yet',
  '/setup/': 'opening a new place, before sign in, once',
  '/lock/': 'opens before the PIN, and fetches Home itself',
  '/install/': 'the installation guide, opened from a card once',
  '/privacy/': 'a public page, read rarely',
  '/terms/': 'a public page, read rarely',
  '/screen/': "the customer's screen, on a device of its own",
}

// ===== 3. Drawn without the app's menu (AppShell) =====
// AppFreshness must know them: it reloads any other screen that has not
// drawn itself 2.5 seconds after a tap. Found 2026-12-22: the setup page
// was missing here, so it reloaded and wiped what was being typed.
export const WITHOUT_SHELL = [
  '/install/',
  '/lock/',
  '/sign-in/',
  '/setup/',
  '/terms/',
  '/privacy/',
  '/screen/',
]
