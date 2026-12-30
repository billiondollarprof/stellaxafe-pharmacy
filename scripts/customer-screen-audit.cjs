/*
 * scripts/customer-screen-audit.cjs: a till and a customer's screen, side by
 * side, with one made up database between them.
 *
 * Why: request 374. The till and the screen are two devices, so one page alone
 * proves nothing.
 *
 * What it proves: a wrong code connects nothing; the right one goes to the
 * welcome; each line shows as it is added, with the total; a refresh of either
 * one keeps the sale; paid says thank you, then the welcome; no internet keeps
 * the sale and comes back; disconnecting brings a new code; an admin has no
 * button for it.
 * What it cannot prove: the database's rules (014_customer_screens.sql) and the
 * quick signal, which is Supabase's. Here the screen looks by itself, sooner.
 *
 * Usage: scripts/screens/serve.sh, then node scripts/customer-screen-audit.cjs
 *
 * Never: use a real person's details here.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')
const { STORE } = require('./screens/screens-list.cjs')

const BASE = 'http://127.0.0.1:3100'
const SHOTS = process.env.SHOTS
let bad = 0
function check(words, ok, seen = '') {
  console.log(`${ok ? 'OK    ' : 'BROKEN'} ${words}${ok ? '' : ` (saw ${JSON.stringify(seen)})`}`)
  if (!ok) bad++
}
const errors = (page, who) =>
  page.on('pageerror', (error) => check(`no error on the ${who}: ${error.message}`, false))

;(async () => {
  const browser = await chromium.launch()

  // ===== 1. The database between them =====
  let code = null
  let connected = false
  let showing = null
  let offline = false
  const till = {
    'rest/v1/stock_batches': STORE,
    'rpc/make_sale': 17,
    'rest/v1/screens': [],
    'rpc/show_on_screen': (request) => {
      if (connected) showing = JSON.parse(request.postData()).sale
      return connected
    },
    'rpc/disconnect_screen': () => {
      connected = false
      showing = null
      return true
    },
  }

  // ===== 2. The screen, which looks every half second here =====
  const wall = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  await wall.addInitScript(() => {
    const every = window.setInterval
    window.setInterval = (run, ms, ...rest) => every(run, ms >= 5000 ? 500 : ms, ...rest)
  })
  const screen = await wall.newPage()
  errors(screen, 'screen')
  wall.__staff = {}
  await mockSupabase(screen, {
    'rpc/look_at_screen': () =>
      connected ? { number: 1, place: 'Made Up Pharmacy', showing } : null,
  })
  await screen.route('**/rpc/look_at_screen', (route) =>
    offline ? route.abort() : route.fallback(),
  )
  await screen.goto(`${BASE}/screen/`)
  code = await screen.getByTestId('screen-code').innerText()
  check('the screen shows 6 letters and numbers', /^[2-9A-HJ-NP-Z]{6}$/.test(code), code)
  await screen.reload()
  const again = await screen.getByTestId('screen-code').innerText()
  check('the same 6 after a refresh', again === code, again)

  // ===== 3. Connecting =====
  const counter = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await signIn(counter, { role: 'sales' })
  const page = await counter.newPage()
  errors(page, 'till')
  await mockSupabase(page, till)
  // A refusal is not a 200, so it is answered here.
  await page.route('**/rpc/connect_screen', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const typed = JSON.parse(route.request().postData()).typed
    if (typed !== code)
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ code: '22023', message: 'That is not a screen code' }),
      })
    connected = true
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ id: 5, number: 1, code }),
    })
  })
  const button = (name, exact = true) => page.getByRole('button', { name, exact })
  await page.goto(`${BASE}/sell/`)
  await button('Customer’s screen').click()
  check('nothing connects before 6 are typed', await button('Connect').isDisabled())
  await page.getByLabel('Code on the screen').fill('22222')
  check('5 are not enough', await button('Connect').isDisabled())
  await page.getByLabel('Code on the screen').fill('222222')
  await button('Connect').click()
  await page.getByText('Check the 6 letters and numbers on the screen.').waitFor()
  check('a wrong code says so', !connected)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/connect.png` })
  await page.getByLabel('Code on the screen').fill(code.toLowerCase())
  await button('Connect').click()
  await page.getByText('Screen 1 is connected').waitFor()
  await button('Close').click()
  await screen.getByText('Welcome to Made Up Pharmacy').waitFor()
  check('the right one connects, and the screen says welcome', true)

  // ===== 4. A sale, line by line =====
  await page.getByRole('button', { name: /^Paracetamol 125/ }).click()
  await button('Add to the sale').click()
  await screen.getByText('Paracetamol 125 mg/5 ml').waitFor()
  await page.getByRole('button', { name: /^Amoxicillin 500 mg/ }).click()
  await button(/^Card/, false).click()
  await button('Add to the sale').click()
  await screen.getByText('₦1,750.50').waitFor()
  const words = await screen.locator('main').innerText()
  check('two lines and the total', words.includes('Amoxicillin 500 mg'), words)
  check('no seller, stock or expiry date', !/Chioma|left|20[23]\d/.test(words), words)
  if (SHOTS) await screen.screenshot({ path: `${SHOTS}/screen-sale.png` })
  await page.reload()
  await page.getByText('₦1,750.50').first().waitFor()
  await screen.reload()
  await screen.getByText('₦1,750.50').waitFor()
  check('a refresh of both keeps the sale', true)
  offline = true
  await screen.getByText('No internet. Trying again…').waitFor()
  check('no internet: the sale stays', await screen.getByText('₦1,750.50').isVisible())
  offline = false
  await screen.getByText('No internet. Trying again…').waitFor({ state: 'detached' })
  await button('Take out Paracetamol 125 mg/5 ml').click()
  await screen.getByText('Paracetamol 125 mg/5 ml').waitFor({ state: 'detached' })
  check('a line taken out goes from the screen', true)

  // ===== 5. Paid =====
  await button('Take the money').click()
  await button('Cash').click()
  await button('Confirm').click()
  await screen.getByText('Paid. Thank you').waitFor()
  check('paid says thank you', await screen.getByText('₦500').isVisible())
  if (SHOTS) await screen.screenshot({ path: `${SHOTS}/screen-paid.png` })
  await button('Next customer').click()
  await screen.getByText('Welcome to Made Up Pharmacy').waitFor()
  check('the next customer sees the welcome', showing === null, showing)

  // ===== 6. Disconnecting =====
  await button('Screen 1').click()
  await button('Disconnect').click()
  await screen.getByTestId('screen-code').waitFor()
  await screen.waitForFunction(
    (old) => document.querySelector('[data-testid=screen-code]')?.textContent !== old,
    code,
  )
  check('disconnected: a new code on the screen', true)
  await button('Customer’s screen').waitFor()

  // ===== 7. Somebody who does not sell =====
  const office = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await signIn(office, { role: 'admin' })
  const desk = await office.newPage()
  await mockSupabase(desk, till)
  await desk.goto(`${BASE}/sell/`)
  await desk.getByText('The store owner, the pharmacist and sales sell.').waitFor()
  check(
    'an admin has no button for it',
    (await desk.getByRole('button', { name: 'Customer’s screen' }).count()) === 0,
  )

  await browser.close()
  console.log(bad ? `${bad} BROKEN` : "THE CUSTOMER'S SCREEN WORKS")
  process.exit(bad ? 1 : 0)
})().catch((error) => {
  console.error('BROKEN', error.message)
  process.exit(1)
})
