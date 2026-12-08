/*
 * lib/auth/robot-check.ts: Cloudflare Turnstile, the robot check before an
 * email code is sent.
 *
 * Why: request 284 (2026-12-06). Somebody who knows a staff email could ask
 * for codes again and again and use up the 100 emails a day, so real staff
 * could not sign in. With Turnstile switched on in Supabase, a code is only
 * sent when the request carries a pass from Cloudflare's robot check.
 *
 * What shows (request 301, 2026-12-08, Anthony: "the turnstile appears with
 * this write-up... just covering your box... makes it look more like a
 * blocker that it must be a human being... copy [StellaXafe]"): after Send
 * me a code, a card covers the sign in box: a shield, "One quick check",
 * one line, the Cloudflare tick box, and Cancel. The code is sent by itself
 * the moment the check passes. Cancel sends nothing. Copied from
 * StellaXafe's src/shared/HumanCheck.jsx.
 *
 * How: the site key (public, like the Supabase publishable key) is baked in
 * at build time. No key: no check, and sign in works as before. The secret
 * key lives only in Supabase's Auth settings, never here.
 *
 * Never: switch Turnstile on in Supabase for a site whose build has no site
 * key. Every code request would be refused and nobody could sign in.
 */

// ===== 1. The setting =====
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

// The small part of Cloudflare's script this file uses.
type Turnstile = {
  render: (
    box: HTMLElement,
    options: {
      sitekey: string
      appearance: 'always'
      size: 'flexible' | 'compact'
      theme: 'light' | 'dark'
      callback: (token: string) => void
      'error-callback': () => boolean
      'expired-callback': () => void
    },
  ) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

// ===== 2. Load Cloudflare's script once =====
let loading: Promise<Turnstile> | null = null
function loadScript(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = SCRIPT
    tag.async = true
    tag.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile'))
    tag.onerror = () => {
      loading = null
      reject(new Error('turnstile did not load'))
    }
    document.head.appendChild(tag)
  })
  return loading
}

// ===== 3. The card that covers the sign in box =====
// The person pressed Cancel: nothing is sent and nothing is wrong.
export const CHECK_CANCELLED = 'check-cancelled'

const SHIELD =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>'

function makeCard() {
  // Inside the sign in box when there is one (data-robot-cover), else over
  // the whole screen.
  const host = document.querySelector<HTMLElement>('[data-robot-cover]')
  const cover = document.createElement('div')
  cover.className = host ? 'robot-cover' : 'robot-cover robot-cover-screen'
  cover.setAttribute('role', 'dialog')
  cover.setAttribute('aria-modal', 'true')
  cover.setAttribute('aria-labelledby', 'robot-check-title')

  const card = document.createElement('div')
  card.className = 'robot-card'
  const head = document.createElement('div')
  head.className = 'robot-head'
  head.innerHTML = SHIELD
  const title = document.createElement('h2')
  title.id = 'robot-check-title'
  title.textContent = 'One quick check'
  head.appendChild(title)
  const line = document.createElement('p')
  line.textContent = 'Confirm you are human and we will send your code straight away.'
  const box = document.createElement('div')
  box.className = 'robot-box'
  const trouble = document.createElement('p')
  trouble.className = 'robot-trouble'
  trouble.hidden = true
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.className = 'robot-cancel'
  cancel.textContent = 'Cancel'

  card.append(head, line, box, trouble, cancel)
  cover.appendChild(card)
  ;(host ?? document.body).appendChild(cover)
  return { cover, box, trouble, cancel }
}

// ===== 4. Get a pass for one code request =====
// Returns undefined when this build has no site key (no check at all).
// Throws CHECK_CANCELLED when the person pressed Cancel, and another error
// when the check could not load, so the screen can say so.
export async function robotPass(): Promise<string | undefined> {
  if (!TURNSTILE_SITE_KEY) return undefined
  const { cover, box, trouble, cancel } = makeCard()
  try {
    const turnstile = await loadScript()
    return await new Promise<string>((resolve, reject) => {
      // The app's own look (Menu, Dark look), not the device's.
      const dark = document.documentElement.dataset.theme === 'dark'
      // The full width box needs 300 pixels; a small phone gets the compact one.
      const roomy = box.clientWidth >= 300
      const id = turnstile.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: 'always',
        size: roomy ? 'flexible' : 'compact',
        theme: dark ? 'dark' : 'light',
        callback: (token) => {
          window.removeEventListener('keydown', onKey)
          turnstile.remove(id)
          resolve(token)
        },
        // It keeps trying by itself; the card says so.
        'error-callback': () => {
          trouble.textContent = 'The check did not finish. It will try again by itself.'
          trouble.hidden = false
          return true
        },
        'expired-callback': () => turnstile.reset(id),
      })
      const stop = () => {
        window.removeEventListener('keydown', onKey)
        turnstile.remove(id)
        reject(new Error(CHECK_CANCELLED))
      }
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') stop()
      }
      cancel.addEventListener('click', stop)
      window.addEventListener('keydown', onKey)
    })
  } finally {
    cover.remove()
  }
}
