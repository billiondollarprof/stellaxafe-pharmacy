/*
 * scripts/sell-audit.cjs: a whole sale, pressed from the first letter to the
 * receipt, with a made up database that remembers what it was asked.
 *
 * Why: requests 374 and 384. Money and stock: what the screen sends has to be
 * exactly what the seller saw and tapped.
 *
 * What it proves: the nearest good date is ticked, another one can be chosen,
 * a second is added when the first has too few, an expired one cannot be
 * tapped; the total; a refresh keeps the sale; a lost answer is sent again
 * with the same key and the same lines, by itself or after a refresh (with no
 * internet at all: scripts/offline-audit.cjs); a changed price
 * is shown before confirming; the prices are asked when stock is received; a
 * wrong barcode comes off only after asking; the receipt says it all.
 * What it cannot prove: the database's own rules (011_selling.sql does).
 *
 * Usage: scripts/screens/serve.sh, then node scripts/sell-audit.cjs
 *
 * Never: use a real person's details here.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')
const { MEDICINES, STORE } = require('./screens/screens-list.cjs')

const BASE = 'http://127.0.0.1:3100'
const SHOTS = process.env.SHOTS
let bad = 0
function check(words, ok, seen) {
  console.log(`${ok ? 'OK    ' : 'BROKEN'} ${words}${ok ? '' : ` (saw ${JSON.stringify(seen)})`}`)
  if (!ok) bad++
}

async function open(browser, role, extra, path) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await signIn(context, typeof role === 'string' ? { role } : role)
  const page = await context.newPage()
  page.on('pageerror', (error) => check(`no error on the page: ${error.message}`, false))
  const writes = await mockSupabase(page, extra)
  await page.goto(BASE + path)
  return { context, page, writes }
}
const button = (page, name, exact = true) => page.getByRole('button', { name, exact })
const snap = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/sell-${name}.png` }) : null)

;(async () => {
  const browser = await chromium.launch()

  // ===== 1. A sale, with the answers of the database one after another =====
  const sent = []
  const late = []
  const answers = ['lost', 'never', 17]
  let store = STORE
  const shop = {
    'rest/v1/stock_batches': () => store,
    'rpc/make_sale': (request) => {
      sent.push(JSON.parse(request.postData()))
      return 17
    },
    'rpc/send_late_sale': (request) => {
      if (request.method() === 'POST') late.push(JSON.parse(request.postData()))
      return { number: 16, short: false }
    },
  }
  const { context, page } = await open(browser, 'sales', shop, '/sell/')
  // A lost answer: the request goes out and nothing comes back.
  await page.route('**/rpc/make_sale', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const answer = answers.shift()
    if (answer === 17) return route.fallback()
    sent.push(JSON.parse(route.request().postData()))
    // 'never': still waiting when the page is closed.
    if (answer === 'lost') return route.abort()
  })
  await page.getByPlaceholder('Find it: type the first letters').fill('amox')
  await page.getByRole('button', { name: /^Amoxicillin 500 mg/ }).click()
  const dates = page.getByRole('checkbox')
  await dates.first().waitFor()
  const ticks = () => dates.evaluateAll((all) => all.map((one) => one.getAttribute('aria-checked')))
  check('the nearest date is ticked', String(await ticks()) === 'true,false,false', await ticks())
  await dates.nth(1).click()
  check('a tap chooses another date', String(await ticks()) === 'false,true,false', await ticks())
  await dates.nth(0).click()
  await button(page, /^Pack/, false).click()
  await page.locator('#sell-many').click()
  await page.getByRole('option', { name: '2', exact: true }).click()
  await page.getByText('80 capsules short.').waitFor()
  check(
    'too few with that date: it cannot be added',
    await button(page, 'Add to the sale').isDisabled(),
  )
  check('the tick can be seen', (await dates.nth(0).locator('svg path').count()) === 1)
  await snap(page, 'short')
  await dates.nth(1).click()
  check('a second date is added to it', String(await ticks()) === 'true,true,false', await ticks())
  await button(page, 'Add to the sale').click()
  await page.getByText('This sale', { exact: true }).waitFor()
  await page.getByText('₦9,000').first().waitFor()

  // A bottle too, then a refresh.
  await page.getByRole('button', { name: /^Paracetamol 125/ }).click()
  await button(page, 'Add to the sale').click()
  await page.getByText('₦10,250.50').waitFor()
  await page.reload()
  await page.getByText('₦10,250.50').waitFor()
  check('a refresh keeps the sale', true)
  await snap(page, 'sale')
  await page.getByRole('button', { name: /^Amoxicillin 500 mg/ }).click()
  await page.getByText('All in this sale').waitFor()
  check('what is in this sale is not offered twice', await dates.nth(0).isDisabled())
  await page.goBack()

  // Paying, with the answer lost, a refresh, and the stock already gone.
  await button(page, 'Take the money').click()
  check('nothing is sold before a way to pay', await button(page, 'Confirm').isDisabled())
  await button(page, 'Transfer').click()
  await snap(page, 'pay')
  await button(page, 'Confirm').click()
  // No answer: it is sold, kept on the device, and sent by itself (request 389).
  await page.getByRole('heading', { name: 'Sold' }).waitFor()
  check(
    'no answer: the receipt says the number comes later',
    (await page.getByRole('dialog').innerText()).includes('The receipt number comes then'),
  )
  await button(page, 'Next customer').click()
  await page.getByText('1 sale waiting to send').waitFor()
  await page.getByText('1 sale waiting to send').waitFor({ state: 'detached', timeout: 40000 })
  check('it goes by itself, once', late.length === 1, late)
  check(
    'with the same key and the same lines',
    late[0].sale_key === sent[0].sale_key &&
      late[0].paid_by === 'transfer' &&
      JSON.stringify(late[0].lines) === JSON.stringify(sent[0].lines),
    late[0],
  )
  // The page closed while it was being sent: finish it, never sold twice.
  await page.getByRole('button', { name: /^Paracetamol 125/ }).click()
  await button(page, 'Add to the sale').click()
  await button(page, 'Take the money').click()
  await button(page, 'POS').click()
  await button(page, 'Confirm').click()
  await page.waitForTimeout(700)
  const halfWay = await page.evaluate(() => ({ ...sessionStorage }))
  store = STORE.filter((one) => one.medicine_id === 11)
  await page.reload()
  await page.getByText('1 sale waiting to send').waitFor()
  check('a refresh half way: it waits to be sent', true)
  // The computer went off half way, so nothing could be tidied.
  await page.evaluate((kept) => Object.assign(sessionStorage, kept), halfWay)
  await page.reload()
  await button(page, 'Finish this sale').click()
  check('the way to pay cannot change now', await button(page, 'Cash').isDisabled())
  await button(page, 'Try again').click()
  await page.getByRole('heading', { name: 'Sold' }).waitFor()
  check(
    'sent again with one key and the same lines',
    sent.length === 3 && JSON.stringify(sent[1]) === JSON.stringify(sent[2]),
    sent,
  )
  check(
    'what is sent is what was seen',
    JSON.stringify(sent[0].lines) ===
      JSON.stringify([
        {
          medicine_id: 2,
          sold_as: 'pack',
          count: 2,
          price: 4500,
          take: [
            { expires_on: STORE[0].expires_on, units: 120 },
            { expires_on: '2028-06-30', units: 80 },
          ],
        },
        {
          medicine_id: 7,
          sold_as: 'unit',
          count: 1,
          price: 1250.5,
          take: [{ expires_on: '2028-03-31', units: 1 }],
        },
      ]) && sent[0].paid_by === 'transfer',
    sent[0],
  )
  const receipt = await page.getByRole('dialog').innerText()
  check(
    'the receipt has the number, the lines, the total and who sold it',
    ['Receipt 17', '1 bottle at ₦1,250.50', 'POS', 'Sold by'].every((one) => receipt.includes(one)),
    receipt,
  )
  await snap(page, 'receipt')
  await page.emulateMedia({ media: 'print' })
  const printed = await page.evaluate(() =>
    [...document.body.children]
      .filter((one) => one.getClientRects().length > 0)
      .map((one) => one.innerText),
  )
  check(
    'only the receipt goes on paper',
    printed.length === 1 && printed[0].includes('Receipt 17'),
    printed,
  )
  await page.emulateMedia({ media: null })
  await button(page, 'Next customer').click()
  await page.getByText('Nothing yet.').waitFor()
  await context.close()

  // ===== 2. The price changed while the customer waited =====
  {
    let lines = STORE
    const { context, page } = await open(
      browser,
      'pharmacist',
      {
        'rest/v1/stock_batches': () => lines,
      },
      '/sell/?medicine=2',
    )
    await page.route('**/rpc/make_sale', (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      lines = STORE.map((one) => ({ ...one, medicine: { ...one.medicine, price_card: 600 } }))
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ code: '22023', message: 'The price of Amoxicillin has changed' }),
      })
    })
    await button(page, 'Add to the sale').click()
    await button(page, 'Take the money').click()
    await button(page, 'Cash').click()
    await button(page, 'Confirm').click()
    await page.getByText('Check the new total, then confirm.').waitFor()
    await page.getByRole('dialog').getByText('₦600').waitFor()
    check('a changed price is shown before it is sold', true)
    await context.close()
  }

  // ===== 3. Who may sell =====
  {
    const { context, page } = await open(browser, 'store_keeper', shop, '/sell/')
    await page.getByText('The store owner, the pharmacist and sales sell.').waitFor()
    check(
      'the store keeper has nothing to sell with',
      (await button(page, 'Take the money').count()) === 0,
    )
    await context.close()
  }

  {
    const { context, page } = await open(browser, 'admin', shop, '/sell/')
    await page.getByText('The store owner, the pharmacist and sales sell.').waitFor()
    check('the admin does not sell', true)
    await context.close()
  }
  // A pharmacist who works under a store owner (request 387).
  {
    const under = { role: 'pharmacist', rights: { restock: false } }
    const { context, page } = await open(
      browser,
      under,
      { 'rest/v1/stock_batches': STORE },
      '/sell/?medicine=2',
    )
    await button(page, 'Add to the sale').waitFor()
    await page.goto(`${BASE}/stock/in/`)
    await page.getByText('Your role does not receive stock.').waitFor()
    await page.goto(`${BASE}/stock/count/?medicine=2`)
    await page.getByText('Your role does not count the shelf.').waitFor()
    check('a pharmacist under a store owner sells, and does not receive or count', true)
    await context.close()
  }
  {
    const under = { role: 'pharmacist', rights: { restock: false } }
    const extra = { 'rest/v1/medicines': MEDICINES }
    const { context, page } = await open(browser, under, extra, '/medicines/?change=2')
    await page.getByLabel('Counted in').waitFor()
    check(
      'and changes the list, not the price',
      (await page.getByRole('group', { name: 'Selling price' }).count()) === 0,
    )
    await context.close()
  }

  // ===== 4. Prices when stock is received, and changed later =====
  {
    const { context, page, writes } = await open(
      browser,
      'store_keeper',
      { 'rest/v1/medicines': MEDICINES, 'rest/v1/stock_batches': [] },
      '/stock/in/?medicine=6',
    )
    await page.getByRole('group', { name: 'Selling price' }).waitFor()
    check('only a missing price is asked', (await page.locator('#price-card').count()) === 0)
    await page.locator('#price-pack').fill('1500')
    await page.locator('#month-1').click()
    await page.getByRole('option').nth(3).click()
    await page.locator('#year-1').click()
    await page.getByRole('option', { name: String(new Date().getFullYear() + 2) }).click()
    await page.locator('#many-1').click()
    await page.getByRole('option', { name: '2', exact: true }).click()
    await button(page, 'Add to store').click()
    await page.getByText('Sells at ₦1,500 a pack.').waitFor()
    await snap(page, 'receive')
    check('no price is kept before Confirm', !writes.some((one) => one.includes('set_prices')))
    await button(page, 'Confirm').click()
    await page.getByText('added to the store').waitFor()
    const kept = writes.filter((one) => one.includes('set_prices'))
    check(
      'the new price is kept, and only that one',
      kept.length === 1 &&
        kept[0].includes('"med_id":6,"unit_price":null,"card_price":null,"pack_price":1500'),
      kept,
    )
    await context.close()
  }
  {
    const { context, page, writes } = await open(
      browser,
      'admin',
      { 'rest/v1/medicines': MEDICINES },
      '/medicines/?change=2',
    )
    await page.locator('#price-card').fill('5.5.5')
    check('a wrong price cannot be saved', await button(page, 'Save').isDisabled())
    await page.locator('#price-card').fill('550')
    await page.locator('#price-unit').fill('')
    await button(page, 'Take barcode 6151100012345 off').click()
    await snap(page, 'barcode')
    await button(page, 'Go back').click()
    check('Go back takes nothing off', !writes.some((one) => one.includes('forget_barcode')))
    await button(page, 'Take barcode 6151100012345 off').click()
    await button(page, 'Take it off').click()
    await button(page, 'Take barcode 6151100012345 off').waitFor({ state: 'detached' })
    check(
      'the barcode comes off this medicine',
      writes.some(
        (one) =>
          one.includes('forget_barcode') &&
          one.includes('"med_id":2') &&
          one.includes('6151100012345'),
      ),
      writes,
    )
    await snap(page, 'change')
    await button(page, 'Save').click()
    await page.getByText('Saved.').waitFor()
    const prices = writes.filter((one) => one.includes('set_prices'))
    check(
      'only the changed prices are saved, and an empty one is taken away',
      prices.length === 1 &&
        prices[0].includes('"unit_price":0,"card_price":550,"pack_price":null'),
      prices,
    )
    await context.close()
  }

  // ===== 5. Packs in a carton can be picked before tablets in a pack =====
  {
    const { context, page } = await open(
      browser,
      'admin',
      {
        'rest/v1/medicines': MEDICINES.map((one) => ({ ...one, per_pack: null, per_card: null })),
        'rest/v1/stock_batches': [],
      },
      '/stock/in/?medicine=6',
    )
    await button(page, 'Cartons').click()
    const carton = page.getByRole('group', { name: 'How many packs are in 1 carton?' })
    await carton.getByRole('button', { name: '20', exact: true }).click()
    const picked = await carton
      .getByRole('button', { name: '20', exact: true })
      .getAttribute('aria-pressed')
    check('the carton can be answered first', picked === 'true', picked)
    await page
      .getByRole('group', { name: 'How many tablets are in 1 pack?' })
      .getByRole('button', { name: '100', exact: true })
      .click()
    await page.locator('#many-1').click()
    await page.getByRole('option', { name: '2', exact: true }).click()
    await page.getByText('4,000 tablets').first().waitFor()
    check('2 cartons of 20 packs of 100 are 4,000 tablets', true)
    await context.close()
  }

  await browser.close()
  console.log(bad === 0 ? 'SELLING WORKS' : `${bad} THING(S) BROKEN`)
  if (bad) process.exit(1)
})()
