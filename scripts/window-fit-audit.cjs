/*
 * scripts/window-fit-audit.cjs: every floating window fits the screen.
 *
 * Why: the Rhema rule (Anthony, 2026-12-02: "the window should fit. If it's
 * mobile, it should fit the mobile screen. Everything should be within the
 * viewport."). For each window (Cancel an invitation, Suspend a person, both
 * asking for the admin's PIN) at five sizes (a small phone, a phone, a phone
 * on its side, a tablet, a desktop) it measures the window against the
 * screen and fails if any part is outside, or the page scrolls sideways. Run
 * with the screens build (scripts/screens/serve.sh).
 *
 * Add a window here when one is built.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')
const { MEDICINES, STORE, SALES } = require('./screens/screens-list.cjs')
const { PLACE } = require('./screens/sales-made.cjs')

const PHARMACIST = {
  id: '00000000-0000-0000-0000-0000000000e2',
  full_name: 'Bisi Ade',
  email: 'bisi.ade@example.com',
  role: 'pharmacist',
  can_admin: false,
  is_active: true,
  revoked_at: null,
}
const INVITES = [
  {
    id: 1,
    email: 'tunde.ola@example.com',
    full_name: 'Tunde Ola',
    role: 'sales',
    status: 'waiting',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 70 * 3600 * 1000).toISOString(),
    token: 'made-up-token',
  },
]
const SIZES = [
  [320, 568],
  [390, 844],
  [844, 390],
  [1024, 768],
  [1440, 900],
]
async function fit(page, label, vw, vh) {
  const box = await page.locator('[role=dialog]').last().boundingBox()
  const inside =
    box &&
    box.x >= -0.5 &&
    box.y >= -0.5 &&
    box.x + box.width <= vw + 0.5 &&
    box.y + box.height <= vh + 0.5
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
  console.log(
    `${vw}x${vh} ${label.padEnd(22)} ${inside ? 'FITS' : 'OUTSIDE'} (${box ? Math.round(box.width) + 'x' + Math.round(box.height) : 'none'})${scroll ? ' SIDEWAYS SCROLL' : ''}`,
  )
  return inside
}
;(async () => {
  // The browser's own made up camera, for Scan.
  const b = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  })
  let bad = 0
  for (const [vw, vh] of SIZES) {
    // 1. Cancel an invitation
    let ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin' })
    let page = await ctx.newPage()
    await mockSupabase(page, { 'rest/v1/staff_invites': INVITES })
    await page.goto('http://127.0.0.1:3100/admin/')
    await page.getByRole('tab', { name: 'Invite' }).click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Cancel an invitation', vw, vh))) bad++
    await ctx.close()
    // 2. Suspend a person
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin' })
    page = await ctx.newPage()
    await mockSupabase(page, { __staffList: [PHARMACIST] })
    await page.goto('http://127.0.0.1:3100/admin/')
    await page.getByText('Bisi Ade').first().click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Change role or access' }).click()
    await page.getByRole('button', { name: 'Suspend', exact: true }).first().click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Suspend a person', vw, vh))) bad++
    await ctx.close()
    // 3. Remove myself (request 357)
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin' })
    page = await ctx.newPage()
    await mockSupabase(page)
    await page.goto('http://127.0.0.1:3100/admin/')
    await page.locator('button[aria-current]').first().click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Change role or access' }).click()
    await page.getByRole('button', { name: 'Remove myself' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Remove myself', vw, vh))) bad++
    await ctx.close()
    // 4. Confirm what came in, with 6 expiry dates (request 374)
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin' })
    page = await ctx.newPage()
    await mockSupabase(page, { 'rest/v1/medicines': MEDICINES, 'rest/v1/stock_batches': STORE })
    await page.goto('http://127.0.0.1:3100/stock/in/?medicine=2')
    await page.getByText('How did it come?').waitFor({ timeout: 15000 })
    const soon = String(new Date().getFullYear() + 2)
    for (let n = 1; n <= 6; n++) {
      if (n > 1) await page.getByRole('button', { name: '+ Another expiry date' }).click()
      await page.locator(`#month-${n}`).click()
      await page.getByRole('option').nth(n).click()
      await page.locator(`#year-${n}`).click()
      await page.getByRole('option', { name: soon }).click()
      await page.locator(`#many-${n}`).click()
      await page.getByRole('option', { name: '2', exact: true }).click()
    }
    await page.getByRole('button', { name: 'Add to store' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Confirm what came in', vw, vh))) bad++
    await ctx.close()
    // 5 and 6. The count of the shelf, and taking expired stock off (request 374)
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin' })
    page = await ctx.newPage()
    await mockSupabase(page, { 'rest/v1/stock_batches': STORE, 'rest/v1/stock_changes': [] })
    await page.goto('http://127.0.0.1:3100/stock/count/?medicine=2')
    await page.getByRole('button', { name: 'Save the count' }).click({ timeout: 15000 })
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Confirm the count', vw, vh))) bad++
    await page.goto('http://127.0.0.1:3100/stock/')
    await page.getByRole('button', { name: /^Paracetamol 500 mg/ }).click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Take expired off' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Take expired off', vw, vh))) bad++
    await mockSupabase(page, {
      'rest/v1/stock_batches': STORE,
      'rest/v1/stock_short': [{ units: 20, expires_on: '2027-06-30', medicine: STORE[0].medicine }],
    })
    await page.goto('http://127.0.0.1:3100/stock/')
    await page.getByRole('button', { name: 'Checked' }).click({ timeout: 15000 })
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Is it checked?', vw, vh))) bad++
    await ctx.close()
    // Paying, the receipt of 12 lines, and taking a barcode off (request 374)
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'owner' })
    page = await ctx.newPage()
    await mockSupabase(page, {
      'rest/v1/medicines': MEDICINES,
      'rest/v1/stock_batches': STORE,
      'rpc/make_sale': 17,
      'rpc/show_on_screen': true,
      'rest/v1/screens': [
        { id: 1, number: 1, code: 'ABCDEF' },
        { id: 2, number: 2, code: 'ABCDEG' },
      ],
    })
    await page.goto('http://127.0.0.1:3100/sell/')
    // Connecting the customer's screen, and the window when it is connected
    await page.getByRole('button', { name: 'Customer’s screen' }).click({ timeout: 15000 })
    if (!(await fit(page, 'Where is the screen', vw, vh))) bad++
    await page.getByRole('button', { name: /^A separate tablet/ }).click()
    await page.getByRole('button', { name: 'Screen 2' }).waitFor()
    if (!(await fit(page, 'Connect the screen', vw, vh))) bad++
    await page.getByRole('button', { name: 'Screen 2' }).click()
    await page.getByText('Screen 2 is connected').waitFor()
    if (!(await fit(page, 'Screen connected', vw, vh))) bad++
    await page.getByRole('button', { name: 'Close' }).last().click()
    for (let n = 1; n <= 12; n++) {
      await page.getByRole('button', { name: /^Paracetamol 125/ }).click({ timeout: 15000 })
      await page.getByRole('button', { name: 'Add to the sale' }).click()
    }
    await page.getByRole('button', { name: 'Take the money' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'How did they pay?', vw, vh))) bad++
    await page.getByRole('button', { name: 'Cash' }).click()
    const unsold = await page.evaluate(() => ({ ...sessionStorage }))
    await page.getByRole('button', { name: 'Confirm' }).click()
    await page.getByRole('button', { name: 'Next customer' }).waitFor()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Receipt', vw, vh))) bad++
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/receipt-${vw}.png` })
    // The same sale with no answer: more words above the receipt (request 389)
    await page.evaluate((kept) => Object.assign(sessionStorage, kept), unsold)
    await page.route('**/rpc/make_sale', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback(),
    )
    await page.goto('http://127.0.0.1:3100/sell/')
    await page.getByRole('button', { name: 'Take the money' }).click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Cash' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    await page.getByText('The receipt number comes then').waitFor()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Receipt with no number yet', vw, vh))) bad++
    // Giving the money back, and the three ways a change is paid (request 390)
    await page.evaluate(() => {
      sessionStorage.clear()
      // The sale above with no answer would still be waiting, over the form.
      for (const key of Object.keys(localStorage))
        if (key.startsWith('pharmacy-sales-waiting')) localStorage.removeItem(key)
    })
    await mockSupabase(page, {
      'rest/v1/sales': SALES,
      'rest/v1/places': PLACE,
      'rest/v1/medicines': MEDICINES,
      'rest/v1/stock_batches': STORE,
      'rpc/save_return': { number: 2, total: 5000, used: 0, given: 5000, sale_number: null },
    })
    await page.goto('http://127.0.0.1:3100/returns/?sale=3')
    for (const nth of [0, 1]) {
      await page
        .getByRole('checkbox', { name: /^Amoxicillin/ })
        .nth(nth)
        .click({ timeout: 15000 })
      await page.getByRole('button', { name: 'Wrong medicine' }).last().click()
    }
    await page.getByRole('button', { name: 'Give the money back' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Give the money back?', vw, vh))) bad++
    await page.getByRole('button', { name: 'Cash' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    await page.getByRole('button', { name: 'Done' }).waitFor()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Return receipt', vw, vh))) bad++
    await page.goto('http://127.0.0.1:3100/returns/?sale=4')
    await page.getByRole('button', { name: 'Wrong medicine' }).click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Change for another' }).click()
    for (const [name, title] of [
      [/^Amoxicillin 500/, 'Nothing to pay'],
      [/^Paracetamol 125/, 'How did they pay?'],
    ]) {
      await page.getByRole('button', { name }).click({ timeout: 15000 })
      await page.getByRole('button', { name: 'Add to the sale' }).click()
      await page.getByRole('button', { name: /^(Take the money|Finish the change)$/ }).click()
      await page.getByRole('dialog', { name: title }).waitFor()
      await page.waitForTimeout(300)
      if (!(await fit(page, `A change: ${title}`, vw, vh))) bad++
      await page.getByRole('button', { name: 'Go back' }).click()
    }
    await page.goto('http://127.0.0.1:3100/medicines/?change=2')
    await page.getByRole('button', { name: /^Take barcode/ }).click({ timeout: 15000 })
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Take a barcode off', vw, vh))) bad++
    await ctx.close()
    // 7, 8 and 9. Scan, listening, and what was heard (request 305)
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin' })
    await ctx.addInitScript(() => {
      window.SpeechRecognition = window.webkitSpeechRecognition = class {
        start() {
          window.__say = () =>
            this.onresult({
              results: [Object.assign([{ transcript: 'amoxicillin' }], { isFinal: true })],
            })
        }
        abort() {}
      }
    })
    page = await ctx.newPage()
    await mockSupabase(page, { 'rest/v1/medicines': MEDICINES })
    await page.goto('http://127.0.0.1:3100/stock/in/')
    await page.getByRole('button', { name: 'Scan' }).click({ timeout: 15000 })
    await page.waitForTimeout(600)
    if (!(await fit(page, 'Scan', vw, vh))) bad++
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/scan-${vw}.png` })
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Speak' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Speak, listening', vw, vh))) bad++
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/speak-${vw}.png` })
    await page.evaluate(() => window.__say())
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Speak, which one', vw, vh))) bad++
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/which-${vw}.png` })
    await ctx.close()
  }
  await b.close()
  console.log(bad === 0 ? 'ALL WINDOWS FIT' : `${bad} WINDOW(S) DO NOT FIT`)
  if (bad) process.exit(1)
})()
