/*
 * scripts/csp-check.cjs: every screen still works under the strict content
 * security policy (the browser rule saying which code may run).
 *
 * Why: request 284 (2026-12-06). scripts/headers-finish.mjs allows only the
 * inline scripts the build wrote, by fingerprint. If one were missed, the
 * browser would refuse it and the screen could stay on the logo for ever.
 * This serves the policy from web/out/_headers with every page of the
 * screens build, opens every screen as a made up admin, and fails if the
 * browser refused anything or the screen did not come to life (the
 * "Opening" logo goes and a heading or a button shows).
 *
 * Usage (from the repo root):
 *   scripts/screens/serve.sh
 *   NEXT_PUBLIC_SUPABASE_URL=http://fake-supabase.local node scripts/headers-finish.mjs
 *   node scripts/csp-check.cjs
 *
 * Never: point it at the live site. It uses the screens build and made up
 * data only.
 */
const { readFileSync, readdirSync, statSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')

// ===== 1. The policy, read from the finished build =====
const BASE = 'http://127.0.0.1:3100'
const OUT = join(__dirname, '..', 'web', 'out')
// Each screen has its own rule (written by headers-finish.mjs); any other
// address gets the general one (/*), like Cloudflare does.
const POLICIES = {}
let rulePath = ''
for (const line of readFileSync(join(OUT, '_headers'), 'utf8').split('\n')) {
  if (line.startsWith('/')) rulePath = line.trim()
  else if (line.trimStart().startsWith('Content-Security-Policy:') && !line.startsWith('#')) {
    POLICIES[rulePath] = line.split('Content-Security-Policy:')[1].trim()
  }
}
const policyFor = (path) => POLICIES[path] ?? POLICIES['/*']
for (const policy of Object.values(POLICIES)) {
  if (/script-src[^;]*'unsafe-inline'/.test(policy)) {
    console.error('A policy still allows inline scripts. Run scripts/headers-finish.mjs first.')
    process.exit(1)
  }
}

// ===== 2. Every screen in the build (each folder with an index.html) =====
function screens(dir, base = '/') {
  const found = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (!statSync(path).isDirectory() || name.startsWith('_')) continue
    const here = `${base}${name}/`
    try {
      statSync(join(path, 'index.html'))
      found.push(here)
    } catch {
      // A folder with no page of its own (only deeper pages).
    }
    found.push(...screens(path, here))
  }
  return found
}
const PATHS = ['/', ...screens(OUT)]

// ===== 3. Open each one under the policy =====
;(async () => {
  const browser = await chromium.launch()
  let bad = 0
  for (const path of PATHS) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await signIn(context, { name: 'Ada Admin', role: 'admin', admin: true, medical: true })
    const page = await context.newPage()
    await mockSupabase(page)
    // The screens server sends no headers, so add each page's own policy.
    await page.route(`${BASE}/**`, async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback()
      const response = await route.fetch()
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          'content-security-policy': policyFor(new URL(route.request().url()).pathname),
        },
      })
    })
    const refused = []
    page.on('console', (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text())) refused.push(message.text())
    })
    await page.goto(BASE + path)
    const alive = await page
      .waitForFunction(
        () => {
          // Alive: the "Opening" logo has gone and a button or heading shows.
          const opening = document.querySelector('[role="status"][aria-label^="Opening"]')
          const shown = [...document.querySelectorAll('h1, h2, button')].some(
            (el) => el.getBoundingClientRect().height > 0,
          )
          return !opening && shown
        },
        null,
        { timeout: 15000 },
      )
      .then(() => true)
      .catch(() => false)
    await page.waitForTimeout(500)
    const ok = alive && refused.length === 0
    if (!ok) bad++
    console.log(`${ok ? 'OK     ' : 'BROKEN '} ${path}${alive ? '' : ' (never came to life)'}`)
    for (const line of refused) console.log(`        ${line.slice(0, 200)}`)
    await context.close()
  }
  await browser.close()
  console.log(
    bad === 0 ? `ALL ${PATHS.length} SCREENS WORK UNDER THE POLICY` : `${bad} SCREEN(S) BROKEN`,
  )
  if (bad) process.exit(1)
})()
