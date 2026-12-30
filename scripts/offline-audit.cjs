/*
 * scripts/offline-audit.cjs: a pharmacy's evening with no internet, pressed
 * from the first sale to the moment the internet is back.
 *
 * Why: request 389 (Anthony, 2026-12-30): "it can last even when they refresh
 * the computer. The log is still there, so it can be uploaded to the internet,
 * so nothing is lost."
 *
 * What it proves: with the internet off the app opens, sells, survives a
 * refresh, unlocks with the PIN (5 wrong tries at most), keeps the seller in
 * when their hour's pass has run out, and every screen opens; back online each
 * sale goes once, in order, as it was sold; a refused one stays, with no way to
 * throw it away; nothing but the app's own files is in the file store.
 * What it cannot prove: the database's rules (015_offline_sales.sql does).
 *
 * Usage: scripts/screens/serve.sh offline-audit, then node scripts/offline-audit.cjs
 * (the build needs a name, because one made by hand keeps nothing).
 *
 * Never: use a real person's details here.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase, STAFF_ID } = require('./screens/mock.cjs')
const { STORE } = require('./screens/screens-list.cjs')

const BASE = 'http://127.0.0.1:3100'
const SHOTS = process.env.SHOTS
let bad = 0
function check(words, ok, seen) {
  console.log(`${ok ? 'OK    ' : 'BROKEN'} ${words}${ok ? '' : ` (saw ${JSON.stringify(seen)})`}`)
  if (!ok) bad++
}
const button = (page, name, exact = true) => page.getByRole('button', { name, exact })
const snap = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/offline-${name}.png` }) : 0)

// ===== 1. A device where Chioma is signed in, kept like a real one =====
async function device(browser, answers) {
  const first = await browser.newContext()
  await signIn(first, { role: 'sales', locked: true })
  const seed = await first.newPage()
  await seed.goto(`${BASE}/version.json`)
  const storageState = await first.storageState()
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 844 },
  })
  context.__staff = first.__staff
  context.__rights = first.__rights
  await first.close()
  const net = { on: true }
  async function newPage() {
    const page = await context.newPage()
    page.on('pageerror', (error) => check(`no error on the page: ${error.message}`, false))
    await mockSupabase(page, answers)
    // The made up database is out of reach too when the internet is off.
    await page.route('http://fake-supabase.local/**', (route) =>
      net.on ? route.fallback() : route.abort('internetdisconnected'),
    )
    return page
  }
  return {
    context,
    newPage,
    async internet(on) {
      net.on = on
      await context.setOffline(!on)
    },
  }
}
async function typePin(page, pin) {
  if (!(await page.getByText('Enter your 4 digit PIN').isVisible()))
    await page.getByRole('button', { name: 'Unlock' }).first().click()
  await page.getByText('Enter your 4 digit PIN').waitFor()
  await page.locator('input').first().click()
  await page.keyboard.type(pin, { delay: 30 })
}
async function sell(page, name, way) {
  await page.getByRole('button', { name }).click()
  await button(page, 'Add to the sale').click()
  await button(page, 'Take the money').click()
  await button(page, way).click()
  await button(page, 'Confirm').click()
  await page.getByRole('heading', { name: 'Sold' }).waitFor()
}

;(async () => {
  const browser = await chromium.launch()
  const late = []
  let refuse = null
  const { context, newPage, internet } = await device(browser, {
    'rest/v1/stock_batches': STORE,
    'rpc/check_my_pin': (request) =>
      JSON.parse(request.postData() ?? '{}').pin === '2580' ? 'ok' : 'wrong',
    'rpc/send_late_sale': (request) => {
      if (request.method() === 'POST') late.push(JSON.parse(request.postData()))
      return { number: 40 + late.length, short: false }
    },
  })
  const page = await newPage()
  await page.route('**/rpc/send_late_sale', (route) =>
    refuse && route.request().method() === 'POST'
      ? route.fulfill({
          status: 400,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ code: '22023', message: refuse }),
        })
      : route.fallback(),
  )

  // ===== 2. A morning with internet =====
  await page.goto(`${BASE}/sell/`)
  await typePin(page, '2580')
  await page.waitForURL(`${BASE}/`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(
    async () => {
      const names = await caches.keys()
      return names.length === 1 && Boolean(await caches.match('/sell/'))
    },
    null,
    { timeout: 30000 },
  )
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await page.goto(`${BASE}/sell/`)
  await page.getByRole('button', { name: /^Paracetamol 125/ }).waitFor()
  await page.waitForTimeout(500)
  check(
    'the PIN is not on the device as it was typed',
    !(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes('2580'),
  )

  // ===== 3. The internet goes: a sale =====
  await internet(false)
  await page.reload()
  await page.getByText('No internet. You can still sell.').waitFor()
  check('a refresh with no internet opens Sell with the list', true)
  await snap(page, 'sell')
  const leftOf = async () =>
    (await page.getByRole('button', { name: /^Paracetamol 125/ }).innerText()).split('\n')[1]
  const before = await leftOf()
  await page.getByRole('button', { name: /^Paracetamol 125/ }).click()
  await button(page, 'Add to the sale').click()
  await button(page, 'Take the money').click()
  await button(page, 'Cash').click()
  const from = Date.now()
  await button(page, 'Confirm').click()
  await page.getByRole('heading', { name: 'Sold' }).waitFor()
  check('it is sold at once', Date.now() - from < 1000, Date.now() - from)
  const words = await page.getByRole('dialog').innerText()
  check(
    'the receipt is there, and says when its number comes',
    words.includes('₦1,250.50') && words.includes('The receipt number comes then'),
    words,
  )
  await snap(page, 'sold')
  await button(page, 'Next customer').click()
  await page.getByText('1 sale waiting to send').waitFor()
  check('the store is less by what was sold', (await leftOf()) !== before, before)

  // ===== 4. A refresh after their hour's pass has run out =====
  await page.evaluate((id) => {
    const name = `pharmacy-auth-${id}`
    const pass = JSON.parse(localStorage.getItem(name))
    localStorage.setItem(name, JSON.stringify({ ...pass, expires_at: 1000 }))
  }, STAFF_ID)
  await page.reload()
  await page.getByText('1 sale waiting to send').waitFor()
  check('the sale is still there after a refresh, and the seller still in', true)
  await sell(page, /^Amoxicillin 500 mg/, 'Transfer')
  await button(page, 'Next customer').click()
  await button(page, '2 sales waiting to send').click()
  const list = await page.getByText('Safe on this device').locator('..').innerText()
  check('the list shows both', list.split('Sends by itself').length === 3, list)
  check('and no way to throw one away', (await button(page, 'Discard').count()) === 0)
  await snap(page, 'waiting')

  // ===== 5. The PIN =====
  const lockNow = () =>
    page.evaluate(() => {
      const all = JSON.parse(localStorage.getItem('pharmacy-device-accounts'))
      localStorage.setItem(
        'pharmacy-device-accounts',
        JSON.stringify(all.map((one) => ({ ...one, locked: true }))),
      )
    })
  await lockNow()
  await page.goto(`${BASE}/sell/`)
  await typePin(page, '1111')
  await page.getByText('That PIN is not right').waitFor()
  await typePin(page, '2580')
  await page.waitForURL(`${BASE}/`)
  check('the PIN opens it with no internet, and a wrong one does not', true)
  await lockNow()
  await page.goto(`${BASE}/sell/`)
  for (const pin of ['1111', '2222', '3333', '4444']) {
    await typePin(page, pin)
    await page.getByText('That PIN is not right').waitFor()
    await page
      .getByText('That PIN is not right')
      .waitFor({ state: 'detached', timeout: 200 })
      .catch(() => 0)
    await page.waitForTimeout(900)
  }
  await typePin(page, '5555')
  await page.getByText('Connect to the internet, then type').waitFor()
  await page.reload()
  await typePin(page, '2580')
  await page.getByText('Connect to the internet, then type').waitFor()
  check('after 5 wrong tries even the right PIN waits for the internet', true)
  await snap(page, 'pin')

  // ===== 6. Every screen opens, and the customer's screen =====
  const other = await newPage()
  for (const path of ['/', '/stock/', '/medicines/', '/history/', '/lock/', '/sign-in/']) {
    const answer = await other.goto(BASE + path).catch(() => null)
    check(`${path} opens`, answer?.ok() ?? false)
  }
  await other.goto(`${BASE}/screen/?beside=1`)
  await other.locator('main, h1, h2, img, svg').first().waitFor()
  check("the customer's screen opens", true)
  await other.close()

  // ===== 7. The internet is back =====
  check('nothing was sent before', late.length === 0, late)
  await page.evaluate((id) => {
    const name = `pharmacy-auth-${id}`
    const pass = JSON.parse(localStorage.getItem(name))
    localStorage.setItem(
      name,
      JSON.stringify({ ...pass, expires_at: Math.floor(Date.now() / 1000) + 3600 }),
    )
  }, STAFF_ID)
  await internet(true)
  const until = Date.now() + 25000
  while (late.length < 2 && Date.now() < until) await page.waitForTimeout(200)
  await page.waitForTimeout(1500)
  check(
    'both go once, in order, though the screen is locked',
    late.length === 2 &&
      late[0].paid_by === 'cash' &&
      late[1].paid_by === 'transfer' &&
      late[0].sale_key !== late[1].sale_key &&
      late[0].sold_at < late[1].sold_at,
    late,
  )
  await typePin(page, '2580')
  await page.waitForURL(`${BASE}/`)
  check('nothing waits any more', (await page.getByText('waiting to send').count()) === 0)

  // ===== 8. One the database refuses =====
  refuse = 'Amoxicillin had expired'
  await page.goto(`${BASE}/sell/`)
  await page.getByRole('button', { name: /^Paracetamol 125/ }).waitFor()
  await internet(false)
  await sell(page, /^Paracetamol 125/, 'POS')
  await button(page, 'Next customer').click()
  await internet(true)
  await button(page, '1 sale not accepted').click({ timeout: 40000 })
  check(
    'a refused sale stays, and says why',
    (await page.getByText('Not accepted: Amoxicillin had expired').count()) === 1,
  )
  check('with no way to throw it away', (await button(page, 'Discard').count()) === 0)
  await snap(page, 'refused')

  // ===== 9. What is in the file store =====
  const strange = await page.evaluate(async () => {
    const found = []
    for (const name of await caches.keys())
      for (const one of await (await caches.open(name)).keys())
        if (new URL(one.url).origin !== location.origin || /rest|rpc|auth\/v1|api\//.test(one.url))
          found.push(one.url)
    return found
  })
  check("only the app's own files are kept", strange.length === 0, strange)

  await context.close()
  await browser.close()
  console.log(bad === 0 ? 'SELLING WITH NO INTERNET WORKS' : `${bad} THING(S) BROKEN`)
  if (bad) process.exit(1)
})()
