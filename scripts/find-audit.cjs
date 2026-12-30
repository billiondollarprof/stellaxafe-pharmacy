/*
 * scripts/find-audit.cjs: Scan and Speak really find a medicine, under the
 * site's own security policy.
 *
 * Why: request 305. A camera, a microphone and a plugged in scanner cannot be
 * pressed by the other checks, so this one gives the browser a made up camera
 * (a drawn barcode, a little turned), a made up listener and very fast typing.
 *
 * What it proves: a known barcode opens its medicine from a 13 number code, a
 * square code and a plugged in scanner; the camera goes off after; a new
 * barcode is kept with the medicine at Confirm, once; what was said gives the
 * right medicines and waits for a tap; a refusal is explained.
 * What it cannot prove: how well a real phone reads a real pack, or hears.
 *
 * Usage: scripts/screens/serve.sh, then node scripts/find-audit.cjs
 *
 * Never: use a real barcode's owner or a real person's voice here.
 */
const { chromium } = require('playwright')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { writeBarcode, prepareZXingModule } = require('zxing-wasm/writer')
const { signIn, mockSupabase } = require('./screens/mock.cjs')
const { MEDICINES, STORE } = require('./screens/screens-list.cjs')

const BASE = 'http://127.0.0.1:3100'
const KNOWN = '6151100012340' // Amoxicillin 500 mg
const NEW = '4006381333931'
const LINES = MEDICINES.map((one) => (one.id === 2 ? { ...one, barcodes: [{ code: KNOWN }] } : one))
const SHOP = {
  'rest/v1/medicines': LINES,
  'rest/v1/stock_batches': STORE.map((one) => ({
    ...one,
    medicine: LINES.find((line) => line.id === one.medicine_id),
  })),
}
// The rules the site sends, with this check's own inline script allowed.
const HEADERS = readFileSync(join(__dirname, '..', 'web', 'public', '_headers'), 'utf8')
const rule = (name) => HEADERS.match(new RegExp(`^  ${name}: (.*)$`, 'm'))[1]
const RULES = {
  'content-security-policy': rule('Content-Security-Policy').replace(
    "connect-src 'self'",
    "connect-src 'self' http://fake-supabase.local ws://fake-supabase.local",
  ),
  'permissions-policy': rule('Permissions-Policy'),
}

let bad = 0
function check(words, ok) {
  console.log(`${ok ? 'OK    ' : 'BROKEN'} ${words}`)
  if (!ok) bad++
}

// ===== 1. The made up camera and listener =====
function fakes({ picture, says }) {
  window.__tracks = []
  if (picture) {
    navigator.mediaDevices.getUserMedia = async () => {
      if (picture === 'refused') throw new DOMException('no', 'NotAllowedError')
      const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
      const pen = canvas.getContext('2d')
      const image = new Image()
      image.src = picture
      await image.decode()
      const draw = () => {
        pen.fillStyle = '#b9b2a6'
        pen.fillRect(0, 0, 1280, 720)
        pen.save()
        pen.translate(640, 360)
        pen.rotate(0.12)
        pen.filter = 'blur(1px)'
        const tall = image.height > image.width * 0.8 ? 260 : 220
        const wide = (tall * image.width) / image.height
        pen.drawImage(image, -wide / 2, -tall / 2, wide, tall)
        pen.restore()
      }
      setInterval(draw, 60)
      const stream = canvas.captureStream(20)
      window.__tracks.push(...stream.getTracks())
      return stream
    }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() {
      window.__langs = [...(window.__langs ?? []), this.lang]
      window.__starts = [...(window.__starts ?? []), Date.now()]
      this.onstart?.()
      // An iPhone: silent, or words that are never said to be finished.
      if (says === 'silent') return
      if (says?.unfinished) {
        setTimeout(
          () =>
            this.onresult({
              results: [Object.assign([{ transcript: says.unfinished }], { isFinal: false })],
            }),
          300,
        )
        return
      }
      setTimeout(() => {
        if (says === 'refused') this.onerror({ error: 'not-allowed' })
        else if (says === 'other language' && this.lang === 'en-NG')
          this.onerror({ error: 'language-not-supported' })
        else {
          const guesses = Array.isArray(says) ? says : ['paracetamol 500']
          const list = guesses.map((transcript) => ({ transcript }))
          this.onresult({ results: [Object.assign(list, { isFinal: true })] })
        }
        this.onend()
      }, 300)
    }
    abort() {
      window.__stops = (window.__stops ?? 0) + 1
    }
  }
}

// ===== 2. One screen, opened with them =====
async function open(browser, path, given, role = 'admin', extra = {}, phone = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...phone })
  await signIn(context, { role })
  await context.addInitScript(fakes, given)
  const page = await context.newPage()
  const writes = await mockSupabase(page, { ...SHOP, ...extra })
  await page.route(`${BASE}/**`, async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), ...RULES } })
  })
  page.on('console', (one) => {
    if (/Content Security Policy|Refused to|Permissions policy/i.test(one.text()))
      check(`the browser refused something: ${one.text().slice(0, 160)}`, false)
  })
  await page.goto(BASE + path)
  await page.getByRole('button', { name: 'Scan' }).waitFor()
  await page.getByText('Loading…').waitFor({ state: 'detached' })
  return { page, writes, close: () => context.close() }
}
const seen = (page, what, time = 15000) =>
  page
    .getByText(what)
    .first()
    .waitFor({ timeout: time })
    .then(() => true)
    .catch(() => false)
const button = (page, name) => page.getByRole('button', { name, exact: true })

;(async () => {
  // Read from the disk, so nothing is fetched from the internet.
  const wasmBinary = readFileSync(require.resolve('zxing-wasm/writer/zxing_writer.wasm'))
  await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true })
  async function draw(text, format) {
    const { svg, error } = await writeBarcode(text, { format, addQuietZones: true, scale: 6 })
    if (error) throw new Error(error)
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  }
  const known = await draw(KNOWN, 'EAN13')
  const fresh = await draw(NEW, 'EAN13')
  const square = await draw(`010${KNOWN}1728063010MADEUP1`, 'DataMatrix')
  const browser = await chromium.launch()

  await Promise.all([
    // ===== 3. The camera =====
    ...[
      ['a 13 number code', known],
      ['a square code with a batch and a date', square],
    ].map(async ([words, picture]) => {
      const { page, close } = await open(browser, '/stock/in/', { picture })
      await button(page, 'Scan').click()
      check(
        `Receive stock: ${words} opens its medicine`,
        await page
          .waitForURL('**/stock/in/?medicine=2', { timeout: 20000 })
          .then(() => true)
          .catch(() => false),
      )
      check(
        `  and the camera is off`,
        await page.evaluate(() => window.__tracks.every((one) => one.readyState === 'ended')),
      )
      await close()
    }),
    (async () => {
      const { page, writes, close } = await open(
        browser,
        '/stock/in/',
        { picture: fresh },
        'store_keeper',
      )
      await button(page, 'Scan').click()
      check('Receive stock: a new barcode asks for its medicine', await seen(page, NEW))
      await page
        .getByRole('button', { name: /^Paracetamol\s*500 mg/ })
        .first()
        .click()
      await page.locator('#month-1').click()
      await page.getByRole('option').nth(3).click()
      await page.locator('#year-1').click()
      await page
        .getByRole('option', { name: String(new Date().getFullYear() + 2) })
        .first()
        .click()
      await page.locator('#many-1').click()
      await page.getByRole('option', { name: '2', exact: true }).click()
      await button(page, 'Add to store').click()
      check('  the window says so before Confirm', await seen(page, `Barcode ${NEW} will open`))
      check('  nothing is kept before Confirm', !writes.some((one) => /barcode/.test(one)))
      await button(page, 'Confirm').click()
      await seen(page, 'added to the store')
      const taught = writes.filter((one) => /rpc\/teach_barcode/.test(one))
      check(
        '  it is kept once, with the right medicine',
        taught.length === 1 && taught[0].includes(NEW) && taught[0].includes('"med_id":6'),
      )
      check('  and the line about it has gone', !(await seen(page, 'Which medicine is this?', 500)))
      await close()
    })(),
    (async () => {
      const { page, close } = await open(browser, '/medicines/', { picture: fresh }, 'sales')
      await button(page, 'Scan').click()
      check('Medicines: a new barcode is explained to sales', await seen(page, 'New barcode'))
      check('  with no Receive stock button', (await button(page, 'Receive stock').count()) === 0)
      await close()
    })(),
    (async () => {
      const { page, close } = await open(browser, '/stock/', { picture: known })
      await button(page, 'Scan').click()
      check('Stock: the scan opens it, with its dates', await seen(page, 'Count or correct'))
      await close()
    })(),
    (async () => {
      const { page, close } = await open(browser, '/stock/', { picture: 'refused' })
      await button(page, 'Scan').click()
      check('A camera that is not allowed is explained', await seen(page, 'not allowed'))
      await button(page, 'Cancel').click()
      check('  Cancel closes it', (await page.getByRole('dialog').count()) === 0)
      await close()
    })(),
    // A new barcode whose medicine is on no list (request 386).
    (async () => {
      const { page, writes, close } = await open(
        browser,
        '/stock/in/',
        { picture: fresh },
        'admin',
        { 'rest/v1/rpc/add_medicine': 2 },
      )
      await button(page, 'Scan').click()
      await button(page, 'It is not on the list: add it').click()
      check(
        'A new barcode on no list: the form says it',
        await seen(page, `Barcode ${NEW} is kept`),
      )
      await page.locator('#medicine-name').click()
      await page.getByRole('option').first().click()
      await button(page, 'Save').click()
      check(
        '  and it opens in Receive stock',
        await page
          .waitForURL('**/stock/in/?medicine=2', { timeout: 8000 })
          .then(() => true)
          .catch(() => false),
      )
      const taught = writes.filter((one) => /rpc\/teach_barcode/.test(one))
      check('  with its barcode kept once', taught.length === 1 && taught[0].includes(NEW))
      await close()
    })(),
    // ===== 4. A scanner plugged into the computer =====
    (async () => {
      const { page, close } = await open(browser, '/medicines/', {})
      // A slow computer: 80 milliseconds between the numbers.
      await page.keyboard.type(KNOWN, { delay: 80 })
      await page.keyboard.press('Enter')
      check(
        'Medicines: a plugged in scanner opens it, the cursor nowhere',
        await seen(page, 'Add another strength', 4000),
      )
      const box = page.getByRole('searchbox')
      await box.fill('')
      await box.focus()
      await page.keyboard.type(NEW)
      await page.keyboard.press('Enter')
      check('  and in the search box', await seen(page, 'New barcode', 4000))
      check('  which is left empty', (await box.inputValue()) === '')
      await button(page, 'Close').click()
      await box.focus()
      await page.keyboard.type('paracetamol', { delay: 90 })
      await page.keyboard.press('Enter')
      check('  a name typed by a person is only a search', (await box.inputValue()) !== '')
      await close()
    })(),
    // ===== 5. Speaking =====
    (async () => {
      const { page, close } = await open(browser, '/stock/in/', { says: ['a moxie cillin'] })
      await button(page, 'Speak').click()
      check('Speak: the nearest are offered', await seen(page, 'Which one?'))
      const offered = page.getByRole('dialog').getByRole('button', { name: /^Amoxicillin/ })
      check('  2 or 3 of them', [2, 3].includes(await offered.count()))
      check('  and nothing is picked for the person', page.url().endsWith('/stock/in/'))
      await offered.filter({ hasText: '500 mg' }).click()
      check(
        '  the tap opens it',
        await page
          .waitForURL('**/stock/in/?medicine=2', { timeout: 5000 })
          .then(() => true)
          .catch(() => false),
      )
      await close()
    })(),
    (async () => {
      const { page, close } = await open(browser, '/medicines/', { says: ['zinnat suspension'] })
      await button(page, 'Speak').click()
      check('Speak: not on the list says so', await seen(page, 'Not found'))
      await button(page, 'Search for it').click()
      const box = page.getByRole('searchbox')
      check('  and the words go into the search', (await box.inputValue()) === 'zinnat')
      await close()
    })(),
    (async () => {
      const { page, close } = await open(browser, '/medicines/', { says: 'other language' })
      await button(page, 'Speak').click()
      check('Speak: British English when Nigerian is not known', await seen(page, 'Heard:'))
      check('  asked in that order', (await page.evaluate(() => __langs.join())) === 'en-NG,en-GB')
      await close()
    })(),
    // An iPhone (request 386).
    (async () => {
      const iphone = {
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
      }
      const go = (says) => open(browser, '/stock/in/', { says }, 'admin', {}, iphone)
      const one = await go({ unfinished: 'amoxicillin 500' })
      await button(one.page, 'Speak').click()
      check('iPhone: words never said to be finished', await seen(one.page, 'Heard:', 4000))
      check(
        '  British English straight away',
        (await one.page.evaluate(() => __langs.join())) === 'en-GB',
      )
      await button(one.page, 'Say it again').click()
      check('  a second turn hears again', await seen(one.page, 'Heard:', 4000))
      check(
        '  after a rest',
        await one.page.evaluate(() => __starts.length === 2 && __starts[1] - __starts[0] > 1900),
      )
      await one.close()
      const two = await go('silent')
      await button(two.page, 'Speak').click()
      check(
        'iPhone: silence is said, not "Listening" for ever',
        await seen(two.page, 'Nothing was heard', 10000),
      )
      await button(two.page, 'Say it again').click()
      await two.page.getByLabel('Say or type the name').focus()
      await two.page.getByText('Tap the microphone on your keyboard').waitFor()
      const stops = await two.page.evaluate(() => __stops)
      await two.page.keyboard.type('a moxie cillin')
      check('  the keyboard finds the nearest', await seen(two.page, 'Which one?', 3000))
      check('  with the page no longer listening', stops >= 1)
      await two.page
        .getByRole('dialog')
        .getByRole('button', { name: /^Amoxicillin/ })
        .first()
        .click()
      check(
        '  and the tap opens it',
        await two.page
          .waitForURL('**/stock/in/?medicine=*', { timeout: 5000 })
          .then(() => true)
          .catch(() => false),
      )
      await two.close()
    })(),
    (async () => {
      const { page, close } = await open(browser, '/medicines/', { says: 'refused' })
      await button(page, 'Speak').click()
      check('A microphone that is not allowed is explained', await seen(page, 'not allowed'))
      await close()
    })(),
  ])
  await browser.close()
  console.log(bad === 0 ? 'SCAN AND SPEAK WORK' : `${bad} THING(S) BROKEN`)
  if (bad) process.exit(1)
})()
