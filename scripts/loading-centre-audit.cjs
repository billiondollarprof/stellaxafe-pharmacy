/*
 * scripts/loading-centre-audit.cjs: the breathing logo is in the exact
 * middle of the screen while the app opens.
 *
 * Why: Anthony, 2026-12-29 (request 376): "The logo must be in the middle as
 * it's breathing during page loading... check it both on phone, desktop,
 * laptop, different screen sizes."
 *
 * How: the app's own code is held back, so the page stays on its loading
 * screen. Each size is measured twice: as it is, and with the navy page made
 * 120px taller than the screen, as a phone does while its browser bars are
 * up. The logo must stay within 1px of the middle both times.
 * Run scripts/screens/serve.sh first.
 *
 * Never: pass when no loading screen was found.
 */
const { chromium } = require('playwright')

const SIZES = [
  [320, 568, 'small phone'],
  [390, 844, 'phone'],
  [430, 932, 'large phone'],
  [844, 390, 'phone on its side'],
  [820, 1180, 'tablet'],
  [1180, 820, 'tablet on its side'],
  [1366, 768, 'laptop'],
  [1440, 900, 'desktop'],
  [1920, 1080, 'large desktop'],
]

;(async () => {
  const browser = await chromium.launch()
  let bad = 0
  for (const [width, height, label] of SIZES) {
    const page = await browser.newPage({ viewport: { width, height } })
    await page.route('**/*.js', (route) => route.abort())
    await page.goto('http://127.0.0.1:3100/')
    const loading = page.locator('[role=status][aria-label^=Opening]')
    await loading.waitFor({ timeout: 10000 })
    for (const taller of [false, true]) {
      if (taller) await loading.evaluate((el) => (el.style.height = 'calc(100vh + 120px)'))
      // Breathing grows it evenly from its own middle, so the middle holds.
      const box = await loading.locator('img').boundingBox()
      const sideways = box.x + box.width / 2 - width / 2
      const upDown = box.y + box.height / 2 - height / 2
      const ok = Math.abs(sideways) <= 1 && Math.abs(upDown) <= 1
      if (!ok) bad++
      console.log(
        `${ok ? 'MIDDLE' : 'OFF   '} ${label} ${width}x${height}${taller ? ', browser bars up' : ''}: sideways ${sideways.toFixed(1)}, up and down ${upDown.toFixed(1)}`,
      )
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/load-${width}.png` })
    await page.close()
  }
  await browser.close()
  console.log(bad === 0 ? 'THE LOGO IS IN THE MIDDLE' : `${bad} OFF THE MIDDLE`)
  if (bad) process.exit(1)
})()
