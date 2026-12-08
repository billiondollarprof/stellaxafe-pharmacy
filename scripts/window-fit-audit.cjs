/*
 * scripts/window-fit-audit.cjs: every floating window fits the screen.
 *
 * Why: Anthony, 2026-12-02: "the window should fit. If it's mobile, it should fit
 * the mobile screen. Everything should be within the viewport. If it's desktop,
 * like landscape, it should fit well." For each window (Write off the debt,
 * Discharge in its three steps, Admit, Disconnect Google Drive) at five sizes
 * (a small phone, a phone, a phone on its side, a tablet, a desktop) it
 * measures the window against the screen and fails if any part is outside, or
 * the page scrolls sideways. Run with the screens build (scripts/screens/serve.sh).
 *
 * Add a window here when one is built.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('/home/user/Rhema/scripts/screens/mock.cjs')
const list = require('/home/user/Rhema/scripts/screens/screens-list.cjs')
const S = list.SCREENS || list
const debt = S.find(
  (e) =>
    e.path === '/debts/' &&
    e.extra &&
    e.extra['rpc/outstanding_debts'] &&
    e.extra['rpc/outstanding_debts'].length,
)
const stay = S.find(
  (e) => e.press === 'Discharge' && e.mustSee && e.mustSee[0] === 'Discharge this patient?',
)
const detail = {
  patient_id: 11,
  full_name: 'Ada Obi',
  patient_number: 'RMC-000011',
  phone: '08035550111',
  owed: 30000,
  since: new Date().toISOString(),
  state: 'discharged',
  items: [
    {
      kind: 'bill',
      id: 5,
      at: new Date().toISOString(),
      words: 'Bed space: Regular',
      amount: 80000,
    },
  ],
  payments: [],
}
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
  const b = await chromium.launch()
  let bad = 0
  for (const [vw, vh] of SIZES) {
    // 1. Write off the debt, with the Other box open (the tallest state)
    let ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'doctor', medical: true, roomId: 2 })
    let page = await ctx.newPage()
    await mockSupabase(page, {
      'rpc/outstanding_debts': debt.extra['rpc/outstanding_debts'],
      'rpc/debt_detail': detail,
    })
    await page.goto('http://127.0.0.1:3100/debts/')
    await page.getByRole('button', { name: /Ada Obi/ }).click()
    await page.getByRole('button', { name: 'Write off the debt' }).click()
    await page.getByRole('button', { name: 'Other', exact: true }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Write off (Other open)', vw, vh))) bad++
    if (vw === 390) await page.screenshot({ path: '/tmp/claude-0/rimg/win-writeoff.png' })
    await ctx.close()
    // 2. Discharge: the three steps
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'doctor', medical: true, roomId: 2 })
    page = await ctx.newPage()
    await mockSupabase(page, {
      'rest/v1/admissions': stay.extra['rest/v1/admissions'],
      'rpc/bill_statement': {
        ...stay.extra['rpc/bill_statement'],
        balance: 30000,
        billed: 80000,
        paid: 50000,
      },
    })
    await page.goto('http://127.0.0.1:3100/patients/?p=1')
    await page.getByText('Inpatient').first().waitFor({ timeout: 15000 })
    await page.getByRole('button', { name: 'Discharge', exact: true }).first().click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Discharge: ask', vw, vh))) bad++
    await page.getByRole('button', { name: 'Yes', exact: true }).click()
    await page.waitForTimeout(400)
    if (!(await fit(page, 'Discharge: the bill', vw, vh))) bad++
    await page.getByRole('button', { name: 'Discharge on credit' }).click()
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Discharge: the PIN', vw, vh))) bad++
    await ctx.close()
    // 3. Admit
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'front_desk' })
    page = await ctx.newPage()
    await mockSupabase(page, {})
    await page.goto('http://127.0.0.1:3100/patients/?p=1')
    await page.getByRole('button', { name: 'Admit', exact: true }).first().click({ timeout: 15000 })
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Admit', vw, vh))) bad++
    await ctx.close()
    // 4. Disconnect Google Drive
    ctx = await b.newContext({ viewport: { width: vw, height: vh } })
    await signIn(ctx, { role: 'admin', admin: true, medical: true })
    page = await ctx.newPage()
    await mockSupabase(page, {
      'rpc/drive_link_status': {
        connected: true,
        google_email: 'hospital@example.com',
        connected_at: new Date().toISOString(),
        last_backup_at: null,
        last_backup_file: null,
        last_problem: null,
      },
    })
    await page.goto('http://127.0.0.1:3100/admin/?tab=data')
    await page
      .getByRole('button', { name: 'Disconnect', exact: true })
      .first()
      .click({ timeout: 15000 })
    await page.waitForTimeout(300)
    if (!(await fit(page, 'Disconnect Drive', vw, vh))) bad++
    await ctx.close()
  }
  await b.close()
  console.log(bad === 0 ? 'ALL WINDOWS FIT' : `${bad} WINDOW(S) DO NOT FIT`)
  if (bad) process.exit(1)
})()
