/*
 * scripts/e2e-signin.mjs: uses the real sign in, the way pharmacy staff will.
 *
 * What it does: against a throwaway Supabase (started by CI, with two setup
 * codes, for pharmacies A and B, from scripts/e2e-signin.sh) and the built app:
 *   1. A stranger is refused a code.
 *   2. Admin A opens the pharmacy with a setup code and a real email code
 *      (a wrong code opens nothing, a refresh in the middle carries on, and so
 *      does another phone, where the used setup code no longer works), is
 *      stopped until the agreement is ticked, chooses a PIN, and reaches Home
 *      with the pharmacy's name. A refresh keeps it.
 *   3. Admin A invites a pharmacist. The invitation is saved, and is still
 *      there after a refresh.
 *   4. The pharmacist signs in from the link and reaches Home as a
 *      Pharmacist of pharmacy A. Admin A now sees them on Staff.
 *   5. Admin B opens pharmacy B on another device and sees only pharmacy B: not
 *      pharmacy A's pharmacist, and not pharmacy A's invitations. Admin B then
 *      becomes a pharmacist with admin access, and cannot leave as the last admin.
 *   6. Lock screen: a wrong PIN, then the right one; a refresh while locked
 *      stays locked; two people on one device switch by tapping a name; sign
 *      out; five wrong PINs go to Confirm it is you, and a new PIN works.
 * Screenshots of each screen, at a phone width and a desktop width, go to
 * e2e-screens/ for a person to look at.
 *
 * Why: a control that writes nothing looks exactly like one that works.
 * This proves every sign in button really talks to Supabase, and that one
 * pharmacy never sees another's people.
 *
 * Never: point it at the pharmacy's testing or live project. It reads the
 * addresses from the environment, and CI only ever gives it local ones.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { openSetup } from '../worker/src/setup.ts'

// ===== 1. Settings from CI =====
const APP = process.env.APP_URL ?? 'http://127.0.0.1:3000'
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324'
for (const address of [APP, MAILPIT]) {
  if (
    address.includes('supabase.co') ||
    address.includes('workers.dev') ||
    address.includes('stellaxafe.com')
  ) {
    throw new Error('Refusing: e2e only runs against local addresses')
  }
}
// The Worker is not running here, so its setup route is answered by the
// Worker's own code (worker/src/setup.ts), asking the throwaway Supabase.
const WORKER = {
  SUPABASE_URL: process.env.API_URL,
  SUPABASE_KEY: process.env.PUBLIC_KEY,
  APP_SERVER_SECRET: process.env.APP_SERVER_SECRET,
}
const CODES = { a: process.env.SETUP_CODE_A, b: process.env.SETUP_CODE_B }
const SHOTS = 'e2e-screens'
mkdirSync(SHOTS, { recursive: true })

// ===== 2. Helpers =====
let shotNumber = 0
async function shot(page, name) {
  shotNumber += 1
  const file = `${SHOTS}/${String(shotNumber).padStart(2, '0')}-${name}`
  await page.screenshot({ path: `${file}-phone.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.screenshot({ path: `${file}-desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
}

// Pick a line from the app's own drop down (SearchSelect, 2026-11-16): open
// the box by its label, then tap the line.
async function pickFrom(page, label, line) {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByRole('option', { name: line, exact: true }).click()
}

function step(text) {
  console.log(`-- ${text}`)
}

// The newest sign in code sent to one email, from the local mailbox.
async function latestCode(email) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    )
    const found = await search.json()
    const newest = found.messages?.[0]
    if (newest) {
      const message = await (await fetch(`${MAILPIT}/api/v1/message/${newest.ID}`)).json()
      const code = (message.Text || message.HTML || '').match(/\b(\d{6})\b/)
      if (code) return code[1]
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error(`No code arrived for ${email}`)
}

async function clearMailbox() {
  await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' })
}

// Wait until the PIN card has finished checking (its button says Unlock
// again, not Checking).
async function pinCheckDone(page) {
  await page.getByRole('button', { name: 'Unlock', exact: true }).waitFor()
}

// Type digits into the boxes, starting from the first one.
async function typeDigits(page, label, digits) {
  await page.getByLabel(`${label}, digit 1`).click()
  await page.keyboard.type(digits, { delay: 40 })
}

async function signInWithCode(page, email) {
  await clearMailbox()
  await page.getByLabel('Work email').fill(email)
  await page.getByRole('button', { name: 'Send me a code' }).click()
  await page.getByText('Enter your code').waitFor()
  const code = await latestCode(email)
  await typeDigits(page, 'Email code', code)
}

// The agreement tick on the first PIN (request 156). It shows, disabled,
// while the app asks whether this person already agreed, then it is either
// ready to tick or gone (already agreed). Tick it when it is there.
async function tickAgreementIfAsked(page) {
  await page.waitForFunction(() => {
    const box = document.querySelector('input[type=checkbox]')
    return !box || !box.disabled
  })
  const box = page.getByRole('checkbox')
  if (await box.count()) await box.click()
}

async function choosePin(page, pin) {
  await page.getByText('Choose your PIN').waitFor()
  await tickAgreementIfAsked(page)
  await typeDigits(page, 'Choose your PIN', pin)
  await page.getByText('Type it again').waitFor()
  await typeDigits(page, 'Type your PIN again', pin)
}

async function expectHome(page, name) {
  await page.getByText(`, ${name}`).first().waitFor()
  await page.getByText(name, { exact: true }).first().waitFor()
}

// Lock screen and Sign out sit behind the menu button (request 117).
async function openMenuItem(page, words) {
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('menuitem', { name: words }).click()
}

async function openLockCard(page) {
  await page.getByText('Tap anywhere to unlock').waitFor()
  // Straight after a refresh the page may not answer a tap yet, so tap
  // again until the PIN card opens (up to 10 seconds).
  const card = page.getByText('Enter your 4 digit PIN to continue')
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.getByRole('button', { name: 'Unlock' }).first().click()
    if (await card.isVisible()) return
    await page.waitForTimeout(1000)
  }
  await card.waitFor()
}

async function answerSetupRoute(tab) {
  await tab.route('**/api/setup/*', async (route) => {
    const asked = new Request(route.request().url(), {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '192.0.2.1' },
      body: route.request().postData(),
    })
    const answer = await openSetup(asked, WORKER)
    await route.fulfill({
      status: answer.status,
      contentType: 'application/json',
      body: await answer.text(),
    })
  })
}

// Part 1 of the setup screen: the setup code, alone.
async function typeSetupCode(tab, code) {
  await tab.getByLabel('Setup code').fill(code)
  await tab.getByRole('button', { name: 'Carry on' }).click()
}

// Parts 2 and 3: the email, then the code sent to it.
async function useEmail(tab, email) {
  await tab.getByLabel('Email').fill(email)
  await clearMailbox()
  await tab.getByRole('button', { name: 'Send me a code' }).click()
  await tab.getByText('Enter your code').waitFor()
  await typeDigits(tab, 'Email code', await latestCode(email))
}

// Part 4: the person, and what the place is.
async function fillPlace(tab, person, name) {
  const next = tab.getByRole('button', { name: 'Next' })
  await tab.getByRole('radio', { name: /^Pharmacy shop/ }).click()
  await next.click()
  await tab.getByLabel('Name of the place').fill(name)
  await tab.getByLabel('Your full name').fill(person)
  await next.click()
  await tab.getByLabel('State').click()
  await tab.getByRole('option', { name: 'Delta', exact: true }).click()
  await tab.getByLabel('Local government').click()
  await tab.getByRole('option', { name: 'Oshimili South', exact: true }).click()
  await tab.getByLabel('Street address and town').fill('1 Made Up Road, Asaba')
  await next.click()
  await tab.getByLabel('Business phone number').fill('08000000000')
  await tab.getByRole('button', { name: 'Open my place' }).click()
}

// Sign in from an invitation link: the email is already typed in.
async function signInFromLink(tab, email) {
  await tab.goto(`${APP}/sign-in/#email=${encodeURIComponent(email)}`)
  await tab.getByText('Use the account your administrator created for you.').waitFor()
  const filled = await tab.getByLabel('Work email').inputValue()
  if (filled !== email) throw new Error(`The link filled in "${filled}"`)
  await clearMailbox()
  await tab.getByRole('button', { name: 'Send me a code' }).click()
  await tab.getByText('Enter your code').waitFor()
  await typeDigits(tab, 'Email code', await latestCode(email))
}

// ===== 3. The walk through =====
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const problems = []
page.on('pageerror', (error) => problems.push(error.message))
// Browser messages go to the CI log, so a failure can be read without the
// screenshots.
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    console.log(`   browser ${message.type()}: ${message.text().slice(0, 300)}`)
  }
})

// Pharmacy B's device, opened part way through.
let other = null

try {
  step('A new device opens the app and lands on the email step')
  await page.goto(`${APP}/`)
  await page.getByText('Use the account your administrator created for you.').waitFor()
  await shot(page, 'sign-in-email')

  step('An email that is not staff gets a plain message, not a code')
  await page.getByLabel('Work email').fill('stranger@test.pharmacy')
  await page.getByRole('button', { name: 'Send me a code' }).click()
  await page.getByText('We could not send a code to that email').waitFor()
  await shot(page, 'sign-in-unknown-email')

  step('A wrong setup code opens nothing')
  await answerSetupRoute(page)
  await page.getByRole('link', { name: 'I have a setup code' }).click()
  await page.getByText('Type the setup code StellaXafe gave you.').waitFor()
  if (await page.getByLabel('Email').count()) throw new Error('The first screen asks for an email')
  await typeSetupCode(page, 'SX-WRNG-WRNG')
  await page.getByText('This setup code does not work. You have 2 more tries.').waitFor()
  await shot(page, 'setup-wrong-code')

  step('Admin A uses the setup code and a real email code')
  await typeSetupCode(page, CODES.a.toLowerCase())
  await page.getByRole('heading', { name: 'Your email' }).waitFor()
  await shot(page, 'setup-email')
  await useEmail(page, 'admin.a@test.pharmacy')
  await page.getByText('You and your place').waitFor()

  step('A refresh in the middle carries on')
  await page.reload()
  await page.getByText('You and your place').waitFor()

  step('Another phone carries on by signing in with the email; the code is dead')
  const phone = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage()
  await answerSetupRoute(phone)
  await phone.goto(`${APP}/setup/`)
  await typeSetupCode(phone, CODES.a)
  await phone.getByText('This setup code does not work. You have 1 more try.').waitFor()
  await phone.getByRole('link', { name: 'Go to sign in' }).click()
  await phone.getByLabel('Work email').fill('admin.a@test.pharmacy')
  // Supabase sends one code a minute to the same email at most.
  await phone.waitForTimeout(Number(process.env.EMAIL_GAP_MS ?? 1500))
  await clearMailbox()
  await phone.getByRole('button', { name: 'Send me a code' }).click()
  await phone.getByText('Enter your code').waitFor()
  await typeDigits(phone, 'Email code', await latestCode('admin.a@test.pharmacy'))
  await phone.getByText('You and your place').waitFor()
  await phone.context().close()
  await shot(page, 'setup-place')

  step('What is not built yet cannot be chosen; the pharmacy opens')
  if (await page.getByRole('radio', { name: /^Hospital or clinic/ }).isEnabled()) {
    throw new Error('A hospital can be chosen before it is built')
  }
  await fillPlace(page, 'Test Admin A', 'Made Up Pharmacy A')

  step('The PIN does not go on until the agreement is ticked')
  await page.getByText('Choose your PIN').waitFor()
  await shot(page, 'choose-pin')
  await page.waitForFunction(() => {
    const box = document.querySelector('input[type=checkbox]')
    return box && !box.disabled
  })
  await typeDigits(page, 'Choose your PIN', '4821')
  await page.getByText('Tick the box below to agree, then carry on.').waitFor()
  if (await page.getByText('Type it again').count()) {
    throw new Error('The PIN went on without the agreement tick')
  }
  await page.getByRole('checkbox').click()
  await page.getByText('Type it again').waitFor()
  await typeDigits(page, 'Type your PIN again', '4821')

  step('Home shows Admin A, the role and the pharmacy')
  await expectHome(page, 'Test Admin A')
  await page.getByText('Admin · Made Up Pharmacy A').waitFor()
  await shot(page, 'home-admin')

  step('A refresh keeps her signed in and unlocked')
  await page.reload()
  await expectHome(page, 'Test Admin A')

  step('Admin A invites a pharmacist from Staff, Invite')
  await page.goto(`${APP}/admin/`)
  await page.getByRole('heading', { name: /^Staff \(/ }).waitFor()
  await shot(page, 'staff')
  await page.getByRole('tab', { name: 'Invite' }).click()
  await page.getByLabel('Full name').fill('Test Pharmacist A')
  await page.getByLabel('Email').fill('pharmacist.a@test.pharmacy')
  await page.getByRole('radio', { name: /Pharmacist/ }).click()
  await page.getByRole('button', { name: 'Send invitation' }).click()
  // The invitation email is sent by the Worker, which is not running here,
  // so the screen may say the email failed. The invitation itself is saved.
  await page.getByText('pharmacist.a@test.pharmacy · Pharmacist').waitFor()
  await shot(page, 'invite-saved')

  step('A refresh keeps the invitation')
  await page.reload()
  await page.getByRole('tab', { name: 'Invite' }).click()
  await page.getByText('pharmacist.a@test.pharmacy · Pharmacist').waitFor()
  step('The pharmacist signs in on the same device, from Sign in as someone else')
  await openMenuItem(page, 'Lock screen')
  await openLockCard(page)
  await page.getByRole('button', { name: 'Sign in as someone else' }).click()
  await page.getByRole('button', { name: 'Sign in with a different account' }).click()
  await page.getByRole('button', { name: 'Back to the list of names' }).waitFor()
  await signInFromLink(page, 'pharmacist.a@test.pharmacy')
  await choosePin(page, '2580')
  await expectHome(page, 'Test Pharmacist A')
  await page.getByText('Pharmacist · Made Up Pharmacy A').waitFor()
  await shot(page, 'home-pharmacist')

  step('Admin B signs in on another device and sees only pharmacy B')
  other = await browser.newPage({ viewport: { width: 390, height: 844 } })
  other.on('pageerror', (error) => problems.push(`B: ${error.message}`))
  await answerSetupRoute(other)
  await other.goto(`${APP}/setup/`)
  await typeSetupCode(other, CODES.b)
  await useEmail(other, 'admin.b@test.pharmacy')
  await fillPlace(other, 'Test Admin B', 'Made Up Pharmacy B')
  await choosePin(other, '1357')
  await expectHome(other, 'Test Admin B')
  await other.getByText('Admin · Made Up Pharmacy B').waitFor()
  await other.goto(`${APP}/admin/`)
  await other.getByRole('heading', { name: 'Staff (1)' }).waitFor()
  await other.getByRole('tab', { name: 'Invite' }).click()
  await other.getByText('No open invitations.').waitFor()
  if (
    (await other.getByText('Test Pharmacist A').count()) ||
    (await other.getByText('Test Admin A').count())
  ) {
    throw new Error("Pharmacy B can see pharmacy A's people")
  }
  await shot(other, 'pharmacy-b-staff')

  step('Admin B becomes a pharmacist with admin access; the last admin cannot leave')
  await other.getByRole('tab', { name: 'Staff' }).click()
  await other.locator('main button', { hasText: 'Test Admin B' }).first().click()
  await other.getByRole('button', { name: 'Change role or access' }).click()
  await other.getByRole('radio', { name: /^Pharmacist/ }).click()
  await other.getByRole('button', { name: 'Save changes' }).click()
  await other.getByText('Saved.').waitFor()
  await other.reload()
  await other.getByText('Pharmacist, with admin access').first().waitFor()
  await other.locator('main button', { hasText: 'Test Admin B' }).first().click()
  await other.getByRole('button', { name: 'Change role or access' }).click()
  await other.getByRole('button', { name: 'Remove myself' }).click()
  await typeDigits(other, 'Your PIN', '1357')
  await other.getByText('A place needs at least one admin.').waitFor()
  await shot(other, 'last-admin')
  await other.getByRole('button', { name: 'Cancel', exact: true }).click()

  step('Lock screen, a wrong PIN, then the right PIN')
  await openMenuItem(page, 'Lock screen')
  await page.getByText('Tap anywhere to unlock').waitFor()
  await shot(page, 'locked-idle')
  await openLockCard(page)
  await shot(page, 'lock-card')
  await typeDigits(page, 'Your PIN', '0000')
  await page.getByText('That PIN is not right. Try again.').waitFor()
  await pinCheckDone(page)
  await typeDigits(page, 'Your PIN', '2580')
  await expectHome(page, 'Test Pharmacist A')

  step('A refresh while locked stays locked')
  await openMenuItem(page, 'Lock screen')
  await page.getByText('Tap anywhere to unlock').waitFor()
  await page.reload()
  await page.getByText('Tap anywhere to unlock').waitFor()

  step('Admin A taps her own name at the lock screen and uses her own PIN')
  await openLockCard(page)
  await page.getByRole('button', { name: 'Sign in as someone else' }).click()
  await page.getByText('Tap your name, then type your PIN.').waitFor()
  await shot(page, 'choose-account')
  await page.getByRole('button', { name: /Test Admin A/ }).click()
  await openLockCard(page)
  await page.getByText('Welcome back, Test Admin A').waitFor()
  await typeDigits(page, 'Your PIN', '4821')
  await expectHome(page, 'Test Admin A')

  step('Admin A now sees the pharmacist on Staff')
  await page.goto(`${APP}/admin/`)
  await page.getByText('Test Pharmacist A').first().waitFor()

  step('Admin A has the full starter list, medicines and supplies')
  await page.goto(`${APP}/medicines/`)
  const paracetamol = page.getByRole('button', { name: /^Paracetamol \d+ strengths$/ })
  await paracetamol.waitFor()
  const medicineTab = await page.getByRole('tab', { name: /^Medicines \(\d+\)$/ }).innerText()
  const supplyTab = await page.getByRole('tab', { name: /^Supplies \(\d+\)$/ }).innerText()
  if (Number(medicineTab.match(/\d+/)[0]) < 500 || Number(supplyTab.match(/\d+/)[0]) < 100) {
    throw new Error(`The starter list is short: ${medicineTab}, ${supplyTab}`)
  }

  step('Admin A adds a medicine; it is still there after a refresh')
  await page.getByRole('button', { name: 'Add a medicine' }).click()
  await page.locator('#medicine-name').click()
  await page.getByLabel('Type to find').fill('Made Up Tonic')
  await page.getByLabel('Type to find').press('Enter')
  await page.locator('#medicine-strength').click()
  await page.getByRole('option', { name: '100 ml', exact: true }).click()
  await page.locator('#medicine-unit').click()
  await page.getByLabel('Type to find').fill('Bottle')
  await page.getByRole('option', { name: 'Bottle', exact: true }).click()
  await page
    .getByRole('group', { name: 'How many in a pack' })
    .getByRole('button', { name: '20', exact: true })
    .click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('Added to the list.').waitFor()
  await page.reload()
  await page.getByRole('button', { name: 'Made Up Tonic 1 strength' }).click()
  await page.getByText('100 ml · bottle · 20 a pack').waitFor()

  step('Admin A adds a supply on Supplies; a refresh keeps the tab and the supply')
  await page.getByRole('tab', { name: /^Supplies/ }).click()
  await page.getByRole('button', { name: 'Add a supply' }).click()
  await page.locator('#medicine-name').click()
  await page.getByLabel('Type to find').fill('Made Up Splint')
  await page.getByLabel('Type to find').press('Enter')
  await page.locator('#medicine-strength').click()
  await page.getByRole('option', { name: 'Large', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('Added to the list.').waitFor()
  await page.reload()
  await page.getByRole('button', { name: 'Made Up Splint 1 size' }).click()
  await page.getByText('Large · piece').waitFor()
  await page.getByRole('tab', { name: /^Medicines/ }).click()
  await paracetamol.waitFor()
  if (await page.getByRole('button', { name: /^Made Up Splint/ }).count()) {
    throw new Error('The supply shows on the Medicines tab')
  }

  step('Admin A confirms a starter medicine; it stays confirmed after a refresh')
  await paracetamol.click()
  const before = await page.getByText('Not checked', { exact: true }).count()
  await page.getByRole('button', { name: 'Confirm', exact: true }).first().click()
  await page.getByText('Paracetamol confirmed.').waitFor()
  await page.reload()
  await paracetamol.click()
  if ((await page.getByText('Not checked', { exact: true }).count()) !== before - 1) {
    throw new Error('Paracetamol should have one line fewer to check after one confirm')
  }
  await shot(page, 'medicines')

  step('Admin A signs out; the pharmacist is still remembered')
  await openMenuItem(page, 'Sign out')
  await page.getByText('Tap your name, then type your PIN.').waitFor()
  await page.getByRole('button', { name: /Test Pharmacist A/ }).waitFor()
  if (await page.getByRole('button', { name: /Test Admin A/ }).count()) {
    throw new Error('Admin A is still listed after signing out')
  }

  step('Five wrong PINs go straight to Confirm it is you')
  await page.getByRole('button', { name: /Test Pharmacist A/ }).click()
  await openLockCard(page)
  for (let i = 0; i < 4; i++) {
    await typeDigits(page, 'Your PIN', '9999')
    await page.getByText('That PIN is not right. Try again.').waitFor()
    await pinCheckDone(page)
  }
  await typeDigits(page, 'Your PIN', '9999')
  await page.getByText('The PIN was wrong 5 times.').waitFor()
  await page.getByRole('heading', { name: 'Confirm it is you' }).waitFor()
  await shot(page, 'pin-locked-out')

  step('Another email is refused; her own email gets a code; a new PIN works')
  await page.getByLabel('Work email').fill('someone@test.pharmacy')
  await page.getByRole('button', { name: 'Send me a code' }).click()
  await page.getByText('That is not the email Test Pharmacist A was invited with.').waitFor()
  await signInWithCode(page, 'pharmacist.a@test.pharmacy')
  await choosePin(page, '3690')
  await expectHome(page, 'Test Pharmacist A')
  await openMenuItem(page, 'Lock screen')
  await openLockCard(page)
  await typeDigits(page, 'Your PIN', '3690')
  await expectHome(page, 'Test Pharmacist A')

  if (problems.length) throw new Error(`Page errors: ${problems.join(' | ')}`)
  console.log('E2E SIGN IN PASSED')
} catch (error) {
  await page.screenshot({ path: `${SHOTS}/zz-failure.png`, fullPage: true }).catch(() => {})
  console.error('E2E SIGN IN FAILED:', error.message)
  if (other) {
    await other.screenshot({ path: `${SHOTS}/zz-failure-b.png`, fullPage: true }).catch(() => {})
    const otherScreen = await other.innerText('body').catch(() => '')
    console.error("On pharmacy B's screen at the time:\n" + otherScreen.slice(0, 1500))
  }
  const onScreen = await page.innerText('body').catch(() => '')
  console.error('On screen at the time:\n' + onScreen.slice(0, 1500))
  process.exitCode = 1
} finally {
  await browser.close()
}
