/*
 * lib/nav/back.ts: what the Back button goes to.
 *
 * Why: Anthony, 2026-12-29 (request 380): "when you click a back button, it's
 * supposed to take you to the previous page you were before." Entering an
 * expiry date is a step of its own, so Back goes to the list of medicines,
 * not past it. A step is kept in the address (?medicine=2), so the phone's own
 * back swipe does the same thing.
 *
 * Never: call something a step that is only a tab or an opened line.
 */

// ===== 1. Has the person moved inside the app since it was opened? =====
// Kept outside any screen, because each screen may start the shell again.
let moved = false

export function noteMove() {
  moved = true
}

export function hasMoved(): boolean {
  return moved
}

// ===== 2. One step up, when there is no earlier screen to go back to =====
// A refresh or a link opened this screen, so the app cannot go back in time.
const STEPS = ['medicine', 'big', 'add', 'change', 'strength', 'sale']

export function oneStepUp(path: string, search: string): string {
  const asked = new URLSearchParams(search)
  if (STEPS.some((step) => asked.has(step))) {
    STEPS.forEach((step) => asked.delete(step))
    const rest = asked.toString()
    return rest ? `${path}?${rest}` : path
  }
  // "/stock/in/" goes up to "/stock/", and "/stock/" to Home.
  const parts = path.split('/').filter(Boolean).slice(0, -1)
  return parts.length ? `/${parts.join('/')}/` : '/'
}
