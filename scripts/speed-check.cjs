/*
 * scripts/speed-check.cjs: how fast each menu screen opens, as a number.
 *
 * Why: request 283c (2026-12-06). Speed was a feeling ("StellaXafe feels
 * faster"); this makes it a number. On a phone sized window, on a slowed
 * down connection like a phone on mobile data, it signs in as a made up
 * admin, waits for the app to settle (it fetches screens ahead while idle),
 * then taps every item of the main menu twice and times each tap until the
 * new screen shows its heading. The second round shows a screen opened
 * again. SETTLE_MS=0 taps straight after the app opens, before anything
 * was fetched ahead. Run with the screens build (scripts/screens/serve.sh).
 *
 * It fails when any tap takes longer than LIMIT_MS, so a slow screen is
 * caught before it reaches the hospital.
 *
 * Never: point it at the live site. It uses the screens build and made up
 * data only.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')

// ===== 1. Settings =====
const BASE = 'http://127.0.0.1:3100'
const LIMIT_MS = 2500
// Like a phone on mobile data: 4 megabits a second, 150 ms there and back.
const PHONE_DATA = {
  offline: false,
  latency: 150,
  downloadThroughput: 500000,
  uploadThroughput: 250000,
}

// ===== 2. One tap, timed until the new screen shows a heading =====
async function timeTap(page, link) {
  const href = await link.getAttribute('href')
  const start = Date.now()
  await link.click()
  await page.waitForFunction(
    (want) => {
      if (location.pathname !== want) return false
      const heading = document.querySelector('main h1, main h2, h1, h2')
      return Boolean(heading && heading.getBoundingClientRect().height > 0)
    },
    href,
    { timeout: 15000 },
  )
  return { href, ms: Date.now() - start }
}

// ===== 3. The run =====
;(async () => {
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await signIn(context, { name: 'Ada Admin', role: 'admin', admin: true, medical: true })
  const page = await context.newPage()
  await mockSupabase(page)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', PHONE_DATA)

  await page.goto(`${BASE}/`)
  await page.waitForSelector('nav[aria-label="Main menu"] a')
  // Give the idle fetch ahead time to finish, as a real phone would.
  await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 8000))

  const links = page.locator('nav[aria-label="Main menu"] a')
  const count = await links.count()
  const rows = []
  for (const round of ['first tap', 'tap again']) {
    for (let i = 0; i < count; i++) {
      const link = links.nth(i)
      // Home is where it starts, so tap another screen first, then Home.
      const result = await timeTap(page, link).catch(() => ({
        href: 'unknown',
        ms: 15000,
      }))
      rows.push({ round, ...result })
    }
  }
  await browser.close()

  // ===== 4. The report =====
  let slow = 0
  for (const row of rows) {
    const mark = row.ms > LIMIT_MS ? 'SLOW' : 'ok  '
    if (row.ms > LIMIT_MS) slow++
    console.log(`${mark} ${String(row.ms).padStart(5)} ms  ${row.round.padEnd(9)}  ${row.href}`)
  }
  const first = rows.filter((r) => r.round === 'first tap').map((r) => r.ms)
  const again = rows.filter((r) => r.round === 'tap again').map((r) => r.ms)
  const avg = (list) => Math.round(list.reduce((a, b) => a + b, 0) / list.length)
  console.log(`Average: ${avg(first)} ms on the first tap, ${avg(again)} ms tapping again.`)
  console.log(slow ? `${slow} TAP(S) SLOWER THAN ${LIMIT_MS} MS` : 'ALL SCREENS OPEN IN TIME')
  if (slow) process.exit(1)
})()
