/*
 * scripts/returns-audit.cjs: returns, pressed from the receipt number to the
 * return receipt, with a made up database that remembers what it was asked.
 *
 * Why: request 390. Money and stock: what the screen sends has to be exactly
 * what the person saw and tapped.
 *
 * What it proves: who sees which sales; "Do not sell again" is chosen first; a
 * medicine sold with two dates asks which one is on it; damaged never goes on
 * the shelf; Cancel sends nothing; a lost answer is sent again with the same
 * key, and nothing can be changed meanwhile; no internet says so; a change for
 * another asks only for the rest, or gives the balance, or asks nothing, and
 * survives a refresh; the place's own time.
 * What it cannot prove: the database's own rules (016_returns.sql does).
 *
 * Usage: scripts/screens/serve.sh, then node scripts/returns-audit.cjs
 *
 * Never: use a real person's details here.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')
const { STORE, SALES } = require('./screens/screens-list.cjs')
const { PLACE } = require('./screens/sales-made.cjs')

const BASE = 'http://127.0.0.1:3100'
const SHOTS = process.env.SHOTS
let bad = 0
function check(words, ok, seen) {
  console.log(`${ok ? 'OK    ' : 'BROKEN'} ${words}${ok ? '' : ` (saw ${JSON.stringify(seen)})`}`)
  if (!ok) bad++
}

// A page for one role. `sent` is every save_return; `answers` come in turn.
async function open(browser, role, path, answers = [], extra = {}, view = [390, 844]) {
  const context = await browser.newContext({
    viewport: { width: view[0], height: view[1] },
    deviceScaleFactor: SHOTS ? 2 : 1,
  })
  await signIn(context, typeof role === 'string' ? { role } : role)
  const page = await context.newPage()
  page.on('pageerror', (error) => check(`no error on the page: ${error.message}`, false))
  const sent = []
  const writes = await mockSupabase(page, {
    'rest/v1/sales': SALES,
    'rest/v1/places': PLACE,
    'rest/v1/stock_batches': STORE,
    ...extra,
  })
  await page.route('**/rpc/save_return', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent.push(JSON.parse(route.request().postData()))
    const answer = answers.shift()
    if (answer === 'lost') return route.abort()
    if (typeof answer === 'string')
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ code: '22023', message: answer }),
      })
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(answer) })
  })
  await page.goto(BASE + path)
  return { context, page, sent, writes }
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const snap = (page, name) =>
  SHOTS ? page.screenshot({ path: `${SHOTS}/returns-${name}.png`, fullPage: true }) : null
const back = (total, given, sale_number = null) => ({
  number: 2,
  total,
  used: total - given,
  given,
  sale_number,
})

// ===== 1. Two medicines, two dates, the money back, a lost answer =====
async function money(browser) {
  const { context, page, sent } = await open(browser, 'owner', '/returns/', [
    'lost',
    back(5000, 5000),
  ])
  const box = page.getByRole('searchbox')
  await box.waitFor()
  check('the sales of the last 24 hours only', (await page.getByText(/Receipt \d/).count()) === 2)
  await snap(page, 'list')
  await box.fill('99')
  await page.getByText('Not here. It may be older than 24 hours.').waitFor()
  await box.fill('3')
  await page.getByRole('button', { name: /Receipt 3/ }).click()
  await page.getByText('Tick what comes back').waitFor()
  check('nothing ticked: nothing to press', await button(page, 'Give the money back').isDisabled())
  const lines = page.getByRole('checkbox', { name: /^Amoxicillin/ })
  await lines.nth(0).click()
  check(
    'Do not sell again is chosen first',
    (await button(page, 'Do not sell again').getAttribute('aria-pressed')) === 'true',
  )
  check('no reason: it cannot go on', await button(page, 'Give the money back').isDisabled())
  await button(page, 'Damaged').click()
  check('damaged: not for the shelf', await button(page, 'Back on the shelf').isDisabled())
  await button(page, 'Changed their mind').click()
  await button(page, 'Back on the shelf').click()
  await page.getByText('Which date is on it?').waitFor()
  check('a date is asked for first', await button(page, 'Give the money back').isDisabled())
  await page.getByRole('checkbox', { name: /^June 2028/ }).click()
  await page.getByText('Tick the other date as well').waitFor()
  await page.getByRole('checkbox', { name: /^January 2029/ }).click()
  await lines.nth(1).click()
  await button(page, 'Other').nth(1).click()
  await page.getByPlaceholder('Type the reason').fill('The doctor changed it')
  await page.getByText('₦5,000').last().waitFor()
  await snap(page, 'form')
  await button(page, 'Give the money back').click()
  check('no way chosen: no Confirm', await button(page, 'Confirm').isDisabled())
  await button(page, 'Go back').click()
  check('Go back sends nothing', sent.length === 0)
  await button(page, 'Give the money back').click()
  await button(page, 'Transfer').click()
  await snap(page, 'money')
  await button(page, 'Confirm').click()
  await page.getByText('No answer came back').waitFor()
  check('after no answer, cash cannot be chosen', await button(page, 'Cash').isDisabled())
  await button(page, 'Go back').click()
  check('and the form is closed', (await page.getByRole('checkbox').count()) === 0)
  await button(page, 'Finish this return').click()
  await button(page, 'Try again').click()
  await page
    .getByText(/^Return 2, for receipt 3/)
    .first()
    .waitFor()
  check('the same return, with the same key', JSON.stringify(sent[0]) === JSON.stringify(sent[1]))
  check(
    'exactly what was tapped',
    JSON.stringify([sent[0].sale, sent[0].given_by, sent[0].new_sale, sent[0].items]) ===
      JSON.stringify([
        3,
        'transfer',
        null,
        [
          {
            line_id: 30,
            count: 1,
            reason: 'Changed their mind',
            to_shelf: true,
            take: [
              { expires_on: '2028-06-30', units: 60 },
              { expires_on: '2029-01-31', units: 40 },
            ],
          },
          { line_id: 31, count: 1, reason: 'The doctor changed it', to_shelf: false, take: null },
        ],
      ]),
    sent[0],
  )
  const words = await page.getByRole('dialog').innerText()
  check(
    'the receipt says it all',
    ['₦5,000', 'Changed their mind', 'Given back, transfer'].every((one) => words.includes(one)),
    words,
  )
  await snap(page, 'receipt')
  await button(page, 'Done').click()
  await box.waitFor()
  check('then the list again', new URL(page.url()).search === '')
  await context.close()
}

// ===== 2. Changed for another: more, less, and the same =====
async function change(browser) {
  const { context, page, sent } = await open(browser, 'sales', '/returns/?sale=4', [
    'Amoxicillin has changed its price',
    back(500, 0, 18),
  ])
  const pick = async (name) => {
    await page.getByRole('button', { name }).click()
    await button(page, 'Add to the sale').click()
  }
  const off = () => page.getByRole('button', { name: /^Take out/ }).click()
  await button(page, 'Wrong medicine').click()
  await button(page, 'Back on the shelf').click()
  await page.getByText('Expiry date: June 2028').waitFor()
  await button(page, 'Change for another').click()
  await page.getByText('₦500 came back').waitFor()
  check('nothing is saved yet', sent.length === 0)
  await page.reload()
  await page.getByText('₦500 came back').waitFor()
  check('a refresh keeps it', true)

  // The same price: nothing to choose.
  await pick(/^Amoxicillin 500 mg/)
  await button(page, 'Finish the change').click()
  await page.getByRole('dialog', { name: 'Nothing to pay' }).waitFor()
  await snap(page, 'even')
  await button(page, 'Go back').click()
  await off()

  // More: only the rest is paid.
  await pick(/^Paracetamol 125/)
  await page.getByText('To pay').waitFor()
  await snap(page, 'sell')
  await button(page, 'Take the money').click()
  check(
    'only the rest is asked for',
    (await page.getByRole('dialog').innerText()).includes('₦750.50'),
  )
  await button(page, 'POS').click()
  await snap(page, 'rest')
  await button(page, 'Confirm').click()
  await page.getByText('has changed its price').waitFor()
  await button(page, 'Confirm').click()
  await page
    .getByText(/^Receipt 18/)
    .first()
    .waitFor()
  const words = await page.getByRole('dialog').innerText()
  check(
    'the receipt shows what came back and what was paid',
    ['₦1,250.50', '−₦500', '₦750.50', 'Paid, POS'].every((one) => words.includes(one)),
    words,
  )
  await snap(page, 'swap-receipt')
  const last = sent[1]
  check(
    'the return and the new sale go together',
    last.sale === 4 &&
      last.given_by === null &&
      last.new_sale.paid_by === 'pos' &&
      last.new_sale.lines.length === 1 &&
      last.items[0].take[0].units === 10,
    last,
  )
  await button(page, 'Next customer').click()
  check('the next sale starts empty', (await page.getByText('came back').count()) === 0)
  await context.close()
}

// ===== 3. The new one costs less: the balance goes back =====
async function balance(browser) {
  const { context, page, sent } = await open(browser, 'owner', '/returns/?sale=3', [
    back(4500, 4000, 19),
  ])
  await page
    .getByRole('checkbox', { name: /^Amoxicillin/ })
    .first()
    .click()
  await button(page, 'Wrong medicine').click()
  await button(page, 'Change for another').click()
  await page.getByText('₦4,500 came back').waitFor()
  await page.getByRole('button', { name: /^Amoxicillin 500 mg/ }).click()
  await button(page, 'Add to the sale').click()
  await page.getByText('To give back').waitFor()
  await button(page, 'Finish the change').click()
  await page.getByRole('dialog', { name: 'Give the balance back' }).waitFor()
  check('POS cannot give money back', (await button(page, 'POS').count()) === 0)
  await button(page, 'Cash').click()
  // The internet goes off: it says so, and nothing is sent or locked.
  await context.setOffline(true)
  await button(page, 'Confirm').click()
  await page.getByText('A return needs the internet').waitFor()
  check('no internet: nothing is sent', sent.length === 0)
  await context.setOffline(false)
  await button(page, 'Confirm').click()
  await page
    .getByText(/^Receipt 19/)
    .first()
    .waitFor()
  check('the balance goes back in cash', sent.length === 1 && sent[0].given_by === 'cash', sent)
  check(
    'the receipt says so',
    (await page.getByRole('dialog').innerText()).includes('Given back, cash'),
  )
  await context.close()
}

// ===== 4. Who, the history, a sale already open, and the place's time =====
async function rules(browser) {
  // The admin of a place without a store owner may take back, but does not sell.
  let now = await open(browser, { role: 'admin', rights: { make_owner: true } }, '/returns/?sale=3')
  await now.page.getByText('Tick what comes back').waitFor()
  check(
    'who does not sell cannot change it for another',
    !(await button(now.page, 'Change for another').count()),
  )
  await now.context.close()

  now = await open(browser, 'sales', '/returns/?sale=2')
  await now.page.getByText('This sale cannot be returned').waitFor()
  check('an old sale says it cannot', true)
  await now.page.goto(`${BASE}/history/`)
  await now.page.getByRole('button', { name: /Receipt 4/ }).click()
  check('the history shows what came back', (await now.page.getByText('−₦500').count()) > 0)
  await snap(now.page, 'history')
  await now.page.getByRole('link', { name: 'Return', exact: true }).click()
  await now.page.getByText('Tick what comes back').waitFor()
  await now.page.goBack()
  await now.page.getByRole('button', { name: /Receipt 1 / }).click()
  await now.page.getByRole('dialog').waitFor()
  check(
    'no Return on an old one',
    (await now.page.getByRole('link', { name: 'Return', exact: true }).count()) === 0,
  )
  await now.context.close()

  // A sale half typed in Sell is never mixed with a return.
  now = await open(browser, 'sales', '/sell/')
  await now.page.getByRole('button', { name: /^Paracetamol 125/ }).click()
  await button(now.page, 'Add to the sale').click()
  await now.page.goto(`${BASE}/returns/?sale=4`)
  await button(now.page, 'Wrong medicine').click()
  await button(now.page, 'Change for another').click()
  await now.page.getByText('Sell has a sale that is not finished').waitFor()
  check('a sale already open is left alone', true)
  await now.context.close()

  // The admin chooses the time.
  let minutes = 1440
  const asked = []
  now = await open(browser, 'admin', '/admin/', [], {
    'rest/v1/places': (request) => {
      if (request.method() === 'PATCH') {
        const change = JSON.parse(request.postData())
        asked.push(change)
        minutes = change.return_minutes
      }
      const row = { ...PLACE[0], return_minutes: minutes, name: 'Made Up Pharmacy' }
      return request.headers().accept?.includes('pgrst.object') ? row : [row]
    },
  })
  await now.page.getByRole('tab', { name: 'Our place' }).click()
  await button(now.page, '1 hour').click()
  await now.page.locator('button[aria-pressed="true"]', { hasText: '1 hour' }).waitFor()
  check('the time is saved', JSON.stringify(asked) === '[{"return_minutes":60}]', asked)
  await now.page.reload()
  await now.page.getByRole('tab', { name: 'Our place' }).click()
  await now.page.locator('button[aria-pressed="true"]', { hasText: '1 hour' }).waitFor()
  check('and is there after a refresh', true)
  await snap(now.page, 'setting')
  await now.context.close()
}

;(async () => {
  const browser = await chromium.launch()
  const parts = { money, change, balance, rules }
  await Promise.all(
    Object.entries(parts).map(([name, part]) =>
      part(browser).catch((error) => check(`${name}: ${error.message.slice(0, 500)}`, false)),
    ),
  )
  await browser.close()
  console.log(bad ? `${bad} broken` : 'All good')
  process.exit(bad ? 1 : 0)
})()
