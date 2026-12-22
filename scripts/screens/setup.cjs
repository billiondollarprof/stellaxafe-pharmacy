/*
 * scripts/screens/setup.cjs: uses the setup page (opening a new place) with
 * made up answers, checks its layout at every width, and takes pictures.
 *
 * Why: the other checks open every screen as somebody signed in. The setup
 * page is for somebody who is not staff anywhere yet, so it is walked here
 * (request 357). It also checks that a laboratory's menu has no Medicines.
 *
 * Usage: scripts/screens/serve.sh, then node scripts/screens/setup.cjs
 *
 * Never: point it at the live or testing site. It uses made up data.
 */
const { chromium } = require('playwright')
const { mkdirSync } = require('node:fs')
const { signIn, mockSupabase, layout } = require('./mock.cjs')

const APP = process.env.APP_URL || 'http://127.0.0.1:3100'
const SHOTS = process.env.SHOTS || '/tmp/setup-shots'
mkdirSync(SHOTS, { recursive: true })

const ID = '00000000-0000-0000-0000-0000000000e1'
const problems = []
const check = (good, words) => {
  console.log(`${good ? 'ok  ' : 'BAD '} ${words}`)
  if (!good) problems.push(words)
}

async function shot(page, name) {
  const size = page.viewportSize()
  await page.screenshot({ path: `${SHOTS}/${name}-phone.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.screenshot({ path: `${SHOTS}/${name}-desktop.png`, fullPage: true })
  await page.setViewportSize(size)
}

async function newPhone(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  // Everything here answers at once, so a long wait is a fault.
  context.setDefaultTimeout(8000)
  return context
}

// ===== 1. The setup code, name and email =====
async function theCode(browser) {
  const page = await (await newPhone(browser)).newPage()
  await mockSupabase(page)
  let answer = { status: 404, body: { answer: 'no_code' } }
  const asked = []
  await page.route('**/api/setup/open', (route) => {
    asked.push(JSON.parse(route.request().postData()))
    return route.fulfill({
      status: answer.status,
      contentType: 'application/json',
      body: JSON.stringify(answer.body),
    })
  })
  await page.goto(`${APP}/sign-in/`)
  await page.getByRole('link', { name: 'I have a setup code' }).click()
  const button = page.getByRole('button', { name: 'Carry on' })
  await button.waitFor()
  check(await button.isDisabled(), 'Carry on waits for the code, name and email')
  problems.push(...(await layout(page, '/setup/ code')))
  await shot(page, '1-code')

  await page.getByLabel('Setup code').pressSequentially('sxab23cd45')
  check(
    (await page.getByLabel('Setup code').inputValue()) === 'SX-AB23-CD45',
    'the code tidies itself',
  )
  await page.getByLabel('Your full name').fill('Chioma Eze')
  await page.getByLabel('Your email').fill('chioma@example.com')
  for (const [status, word, says] of [
    [404, 'no_code', 'That setup code does not work.'],
    [429, 'wait', 'Too many wrong codes.'],
    [409, 'has_place', 'This email already belongs to a place.'],
    [502, 'failed', 'That did not work.'],
  ]) {
    answer = { status, body: { answer: word } }
    await button.click()
    await page.getByText(says).waitFor()
    check(true, `says "${says}"`)
  }
  await shot(page, '2-refused')
  problems.push(...(await layout(page, '/setup/ refused')))

  answer = { status: 200, body: { answer: 'ok' } }
  await button.click()
  await page.getByText('Enter your code').waitFor()
  check(
    asked.at(-1).code === 'SX-AB23-CD45' && asked.at(-1).email === 'chioma@example.com',
    'the code, name and email are sent',
  )
  problems.push(...(await layout(page, '/setup/ email code')))
  await page.getByRole('button', { name: 'Back' }).click()
  check(
    (await page.getByLabel('Your full name').inputValue()) === 'Chioma Eze',
    'Back keeps what was typed',
  )
  await page.getByRole('link', { name: 'Back to sign in' }).click()
  await page.getByRole('button', { name: 'Send me a code' }).waitFor()
  check(true, 'Back to sign in goes to sign in')
}

// ===== 2. What the place is =====
async function halfWay(browser, setup) {
  const context = await newPhone(browser)
  await signIn(context)
  // The same session, but not staff anywhere yet.
  await context.addInitScript((id) => {
    localStorage.removeItem('pharmacy-device-accounts')
    localStorage.removeItem('pharmacy-active-account')
    // Half way through, the first time only: a refresh keeps what the app did.
    if (sessionStorage.getItem('started')) return
    sessionStorage.setItem('started', '1')
    localStorage.setItem('pharmacy-setting-up', id)
  }, ID)
  const page = await context.newPage()
  const sent = []
  let opened = 'kind_not_open'
  const writes = await mockSupabase(page, {
    'rpc/my_setup': () => setup,
    'rpc/finish_setup': (req) => {
      sent.push(JSON.parse(req.postData()))
      return opened
    },
    'rpc/my_pin_state': () => 'none',
  })
  await page.goto(`${APP}/setup/`)
  await page.getByText(/^Welcome, /).waitFor()
  return { page, sent, writes, open: (word) => (opened = word) }
}

async function thePlace(browser) {
  const setup = { name: 'Chioma Eze', only_kind: null, open_kinds: ['pharmacy'] }
  const { page, sent, open } = await halfWay(browser, setup)
  const button = page.getByRole('button', { name: 'Open my place' })
  check((await page.getByRole('radio').count()) === 5, 'five kinds of place show')
  check(
    (await page.getByRole('radio', { disabled: true }).count()) === 4,
    'the four not built yet cannot be chosen',
  )
  check(await button.isDisabled(), 'Open waits for the kind, name and state')
  problems.push(...(await layout(page, '/setup/ place')))
  await page.getByRole('radio', { name: /^Pharmacy shop/ }).click()
  await page.getByLabel('Name of the place').fill('Made Up Pharmacy')
  await page.getByLabel('State').click()
  await page.getByLabel('Type to find').fill('De')
  await page.getByRole('option', { name: 'Delta' }).click()
  await page.getByLabel('Phone number of the place').fill('0800')
  await button.click()
  await page.getByText('A phone number has 11 digits').waitFor()
  check(sent.length === 0, 'a short phone number is stopped, nothing sent')
  await shot(page, '3-place')
  await page.getByLabel('Phone number of the place').fill('+234 800 000 0000')
  await button.click()
  await page.getByText('That did not work. Try again').waitFor()
  open('done')
  await button.click()
  await page.getByText('Choose your PIN').waitFor()
  const last = sent.at(-1)
  check(
    last.place === 'pharmacy' &&
      last.place_name === 'Made Up Pharmacy' &&
      last.place_state === 'Delta' &&
      last.place_phone === '08000000000',
    'the place is sent as typed, and the PIN comes next',
  )

  // Paid for one kind: only that one, already chosen.
  const one = await halfWay(browser, { ...setup, only_kind: 'pharmacy' })
  check((await one.page.getByRole('radio').count()) === 1, 'paid for one kind: only that one shows')
  await shot(one.page, '4-one-kind')
  await one.page.getByRole('button', { name: 'Leave, and finish later' }).click()
  await one.page.getByRole('button', { name: 'Send me a code' }).waitFor()
  await one.page.reload()
  await one.page.getByRole('button', { name: 'Send me a code' }).waitFor()
  check(true, 'Leave goes to sign in and stays there after a refresh')
}

// ===== 3. A laboratory's menu and Home =====
async function theMenu(browser) {
  for (const [kind, wanted] of [
    ['pharmacy', true],
    ['laboratory', false],
  ]) {
    const context = await newPhone(browser)
    context.__kind = kind
    await signIn(context)
    const page = await context.newPage()
    await mockSupabase(page)
    await page.goto(`${APP}/`)
    const menu = page.getByRole('navigation', { name: 'Main menu' })
    await menu.getByText('Staff').waitFor()
    check(
      (await menu.getByText('Medicines').count()) > 0 === wanted,
      `a ${kind}: Medicines ${wanted ? 'is' : 'is not'} in the menu`,
    )
    check(
      (await page.getByRole('button', { name: /Sell|Stock|Reports/ }).count()) > 0 === wanted,
      `a ${kind}: Sell and Stock ${wanted ? 'are' : 'are not'} on Home`,
    )
    if (!wanted) await shot(page, '5-laboratory-home')
  }
}

;(async () => {
  const browser = await chromium.launch()
  await Promise.all([theCode(browser), thePlace(browser), theMenu(browser)])
  await browser.close()
  for (const problem of problems) console.log('PROBLEM ' + problem)
  console.log(problems.length ? 'SETUP CHECK FAILED' : 'SETUP CHECK PASSED')
  process.exit(problems.length ? 1 : 0)
})().catch((error) => {
  console.error('SETUP CHECK FAILED:', error.message)
  process.exit(1)
})
