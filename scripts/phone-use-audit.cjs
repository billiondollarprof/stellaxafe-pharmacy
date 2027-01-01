/*
 * scripts/phone-use-audit.cjs: two things only a person using a phone meets.
 *
 *   1. No box on any screen makes an iPhone zoom in. It zooms when the letters
 *      in a box are under 16px, and the page stays cut off at the right.
 *   2. Back goes one step: from a medicine to the list it was picked from,
 *      with the search as it was left, and from a form to its list.
 *
 * Why: Anthony, 2026-12-29 (request 380): "when you click a back button, it's
 * supposed to take you to the previous page you were before." Neither fault
 * shows in a screenshot or a click through.
 *
 * Needs the screens build served first: scripts/screens/serve.sh
 */
const { chromium, devices } = require('playwright')
const { signIn, mockSupabase, showScreen } = require('./screens/mock.cjs')
const { PLACE } = require('./screens/sales-made.cjs')
const { SALES, SCREENS } = require('./screens/screens-list.cjs')

const APP = 'http://127.0.0.1:3100'
const faults = []
const check = (good, words) => {
  if (!good) faults.push(words)
}
// Made up medicines, more than the first 30, so "See all" shows.
const MANY = Array.from({ length: 45 }, (_, index) => ({
  id: index + 1,
  name: `Made Up ${String.fromCharCode(65 + (index % 26))}${index}`,
  strength: '500 mg',
  unit: 'tablet',
  kind: 'medicine',
  per_card: null,
  per_pack: null,
  status: 'standard',
  source: 'starter',
  is_active: true,
  barcodes: [],
}))

// ===== 1. The size of the letters in every box =====
async function boxes(browser) {
  const left = [...SCREENS]
  async function one() {
    for (let screen = left.shift(); screen; screen = left.shift()) {
      const context = await browser.newContext(devices['iPhone 13'])
      await signIn(context, { role: screen.role ?? 'admin', ...screen.who })
      const page = await context.newPage()
      await mockSupabase(page, screen.extra ?? {})
      await showScreen(page, screen, APP + screen.path)
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('input, select, textarea')]
          .filter((box) => !['checkbox', 'radio'].includes(box.type) && box.offsetParent)
          .filter((box) => parseFloat(getComputedStyle(box).fontSize) < 16)
          .map((box) => box.getAttribute('aria-label') || box.id || box.placeholder),
      )
      small.forEach((name) => faults.push(`${screen.path}: "${name}" makes an iPhone zoom in`))
      await context.close()
    }
  }
  await Promise.all([one(), one(), one(), one()])
}

// ===== 2. Back, one step at a time =====
async function backs(browser) {
  const context = await browser.newContext(devices['iPhone 13'])
  await signIn(context, { role: 'admin' })
  const page = await context.newPage()
  await mockSupabase(page, {
    'rest/v1/medicines': MANY,
    'rest/v1/sales': SALES,
    'rest/v1/places': PLACE,
  })
  const back = () => page.getByRole('button', { name: 'Back', exact: true }).click()
  const at = async (address) => {
    await page.waitForURL(APP + address, { timeout: 5000 }).catch(() => {})
    check(page.url() === APP + address, `Expected ${address}, but the page is ${page.url()}`)
  }
  const rows = () => page.getByRole('button', { name: /^Made Up/ })

  await page.goto(`${APP}/stock/`)
  await page.getByRole('button', { name: 'Receive stock', exact: true }).first().click()
  await rows().first().waitFor()
  check(
    (await rows().count()) === 30,
    `Receive stock opens with ${await rows().count()} lines, not 30`,
  )
  await page.getByRole('button', { name: 'See all 45' }).click()
  check((await rows().count()) === 45, 'See all does not show all 45')

  await page.getByRole('searchbox').fill('Made Up B')
  await rows().first().click()
  await page.getByText('How did it come?').waitFor()
  await back()
  await at('/stock/in/')
  await page.getByRole('searchbox').waitFor()
  check((await page.getByRole('searchbox').inputValue()) === 'Made Up B', 'Back lost the search')
  await back()
  await at('/stock/')

  // Opened by a refresh: one step up, not Home.
  await page.goto(`${APP}/stock/in/?medicine=2`)
  await page.getByText('How did it come?').waitFor()
  await back()
  await at('/stock/in/')

  // Medicines: Back closes the form; from Stock in it goes back to Medicines.
  await page.goto(`${APP}/medicines/`)
  await page.getByRole('button', { name: 'Add a medicine' }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).waitFor()
  await back()
  await at('/medicines/')
  await page.getByRole('button', { name: /^Made Up A0/ }).click()
  await page.getByRole('button', { name: 'Change', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await at('/medicines/')
  // The line may still be open.
  const add = page.getByRole('button', { name: /^Add Made Up A0.*to store$/ })
  if (!(await add.count())) await page.getByRole('button', { name: /^Made Up A0/ }).click()
  await add.click()
  await page.getByText('How did it come?').waitFor()
  await back()
  await at('/medicines/')

  // Returns (request 390): the sale, back to the list with the search as it
  // was, and from the history back to the history.
  await page.goto(`${APP}/returns/`)
  await page.getByRole('searchbox').fill('3')
  await page.getByRole('button', { name: /Receipt 3/ }).click()
  await page.getByText('Tick what comes back').waitFor()
  await back()
  await at('/returns/')
  check((await page.getByRole('searchbox').inputValue()) === '3', 'Back lost the receipt number')
  await page.goto(`${APP}/history/`)
  await page.getByRole('button', { name: /Receipt 3/ }).click()
  await page.getByRole('link', { name: 'Return', exact: true }).click()
  await page.getByText('Tick what comes back').waitFor()
  await back()
  await at('/history/')
  await context.close()
}

;(async () => {
  const browser = await chromium.launch()
  await Promise.all([boxes(browser), backs(browser)])
  await browser.close()
  faults.forEach((fault) => console.log(`FAULT: ${fault}`))
  if (faults.length) process.exit(1)
  console.log('BACK GOES ONE STEP, AND NO BOX MAKES A PHONE ZOOM IN')
})()
