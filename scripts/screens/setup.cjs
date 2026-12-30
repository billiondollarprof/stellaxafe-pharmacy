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

// ===== 1. The setup code alone, then the email =====
async function theCode(browser) {
  const page = await (await newPhone(browser)).newPage()
  await mockSupabase(page)
  let answer = { status: 404, body: { answer: 'no_code', tries_left: 2 } }
  const asked = []
  await page.route('**/api/setup/*', (route) => {
    const to = new URL(route.request().url()).pathname
    asked.push({ to, ...JSON.parse(route.request().postData()) })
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
  check((await page.locator('input').count()) === 1, 'the first screen asks for the code alone')
  check(await button.isDisabled(), 'Carry on waits for the whole code')
  problems.push(...(await layout(page, '/setup/ code')))
  await shot(page, '1-code')

  await page.getByLabel('Setup code').pressSequentially('sxab23cd45')
  check(
    (await page.getByLabel('Setup code').inputValue()) === 'SX-AB23-CD45',
    'the code tidies itself',
  )
  for (const [status, body, says] of [
    [404, { answer: 'no_code', tries_left: 2 }, 'You have 2 more tries.'],
    [404, { answer: 'no_code', tries_left: 1 }, 'You have 1 more try.'],
    [502, { answer: 'failed' }, 'That did not work.'],
    [429, { answer: 'wait', minutes: 30 }, 'Wait 30 minutes, then try again.'],
  ]) {
    answer = { status, body }
    await button.click()
    await page.getByText(says).waitFor()
    check(true, `says "${says}"`)
  }
  await shot(page, '2-wait')
  problems.push(...(await layout(page, '/setup/ wait')))

  answer = { status: 200, body: { answer: 'ok' } }
  await button.click()
  await page.getByRole('heading', { name: 'Your email' }).waitFor()
  const last = asked.at(-1)
  check(
    last.to === '/api/setup/code' && last.code === 'SX-AB23-CD45' && !('email' in last),
    'only the code is sent from the first screen',
  )
  const send = page.getByRole('button', { name: 'Send me a code' })
  check(await send.isDisabled(), 'Send waits for an email')
  await page.getByLabel('Email').fill('chioma@example.com')
  for (const [word, says] of [
    ['has_place', 'This email already belongs to a place.'],
    ['has_setup', 'This email has a setup to finish first.'],
  ]) {
    answer = { status: 409, body: { answer: word } }
    await send.click()
    await page.getByText(says).waitFor()
    check(true, `says "${says}"`)
  }
  await shot(page, '3-email')
  problems.push(...(await layout(page, '/setup/ email')))

  answer = { status: 200, body: { answer: 'ok' } }
  await send.click()
  await page.getByText('Enter your code').waitFor()
  check(
    asked.at(-1).to === '/api/setup/open' &&
      asked.at(-1).code === 'SX-AB23-CD45' &&
      asked.at(-1).email === 'chioma@example.com',
    'the code goes again with the email',
  )
  await shot(page, '4-email-code')
  problems.push(...(await layout(page, '/setup/ email code')))
  await page.getByRole('button', { name: 'Back' }).click()
  check(
    (await page.getByLabel('Email').inputValue()) === 'chioma@example.com',
    'Back keeps the email that was typed',
  )
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Go to sign in' }).click()
  await page.getByRole('button', { name: 'Send me a code' }).waitFor()
  check(true, 'Go to sign in goes to sign in')
}

// ===== 1b. A sign in link in the email, instead of a code =====
// Until amaraMED has its own email sender, the email carries a link. It opens
// the sign in page with the session after the #, and the setup must carry on.
async function theLink(browser) {
  const page = await (await newPhone(browser)).newPage()
  await mockSupabase(page, {
    'rpc/my_setup': () => ({ only_kind: null, open_kinds: ['pharmacy'] }),
    'rpc/accept_my_invite': () => null,
    'staff?': () => null,
  })
  const b64 = (words) => Buffer.from(JSON.stringify(words)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp, role: 'authenticated' })}.c2ln`
  await page.goto(
    `${APP}/sign-in/#access_token=${token}&expires_at=${exp}&expires_in=3600&refresh_token=r&token_type=bearer&type=magiclink`,
  )
  await page.getByText('You and your place').waitFor()
  check(true, 'a tapped sign in link carries on with the setup')
  check(!page.url().includes('access_token'), 'the link leaves nothing in the address')
  await page.reload()
  await page.getByText('You and your place').waitFor()
  check(true, 'and a refresh keeps it')

  // The same link opened again: it is used up, but this device already has the
  // setup, so it carries on.
  const used =
    '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  await page.goto('about:blank')
  await page.goto(`${APP}/sign-in/${used}`)
  await page.getByText('You and your place').waitFor()
  check(true, 'a link opened twice still carries on where the first one worked')

  // On a device where it never worked, the page says why.
  const other = await (await newPhone(browser)).newPage()
  await mockSupabase(other)
  await other.goto(`${APP}/sign-in/${used}`)
  await other.getByText('That link was already used or is too old.').waitFor()
  check(true, 'a used link says so on the sign in page')
  problems.push(...(await layout(other, '/sign-in/ used link')))
  await shot(other, '11-used-link')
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
  await page.getByText('You and your place').waitFor()
  return { page, sent, writes, open: (word) => (opened = word) }
}

async function thePlace(browser) {
  const setup = { only_kind: null, open_kinds: ['pharmacy'] }
  const { page, sent, writes, open } = await halfWay(browser, setup)
  const button = page.getByRole('button', { name: 'Open my place' })
  const next = page.getByRole('button', { name: 'Next' })
  const back = page.getByRole('button', { name: 'Back' })
  const at = (n) => page.getByText(`Step ${n} of 4`).waitFor()
  const stepLayout = async (n) => {
    await page.waitForTimeout(600) // the slide is over
    problems.push(...(await layout(page, `/setup/ step ${n}`)))
    await shot(page, `5-place-${n}`)
  }

  // Step 1: what it is.
  await at(1)
  check((await page.getByRole('radio').count()) === 5, 'five kinds of place show')
  check(
    (await page.getByRole('radio', { disabled: true }).count()) === 4,
    'the four not built yet cannot be chosen',
  )
  check((await next.isDisabled()) && (await back.count()) === 0, 'step 1: Next waits, no Back')
  await page.getByRole('radio', { name: /^Pharmacy shop/ }).click()
  await stepLayout(1)
  // A phone's browser bars leave about 660 px. Next is still in sight.
  await page.setViewportSize({ width: 390, height: 660 })
  const box = await next.boundingBox()
  check(box.y + box.height <= 660, 'step 1: Next is in sight without scrolling')
  await page.screenshot({ path: `${SHOTS}/5-place-1-short.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await next.click()

  // Step 2: both names. Enter goes on, as Next does.
  await at(2)
  await page.getByLabel('Name of the place').fill('Made Up Pharmacy')
  check(await next.isDisabled(), 'step 2: Next still waits for the person')
  await page.getByLabel('Your full name').fill('Chioma Eze')
  check(await next.isDisabled(), 'step 2: Next still waits for what they are there')
  check((await page.getByRole('radio').count()) === 3, 'step 2: owner, pharmacist or admin')
  await page.getByRole('radio', { name: /^Store owner/ }).click()
  await stepLayout(2)
  await page.getByLabel('Your full name').press('Enter')

  // Step 3: where. Back and forward again keeps the answers.
  await at(3)
  check(await next.isDisabled(), 'step 3: Next waits for the address')
  const pick = async (box, letters, name) => {
    await page.getByLabel(box, { exact: true }).click()
    await page.getByLabel('Type to find').fill(letters)
    await page.getByRole('option', { name, exact: true }).click()
  }
  await pick('State', 'Ri', 'Rivers')
  await pick('Local government', 'Ob', 'Obio/Akpor')
  await pick('State', 'De', 'Delta')
  check(
    (await page.getByLabel('Local government').innerText()) === 'Choose the local government',
    'another state empties the local government',
  )
  await pick('Local government', 'Oshi', 'Oshimili South')
  check(await next.isDisabled(), 'step 3: Next still waits for the street')
  await page.getByLabel('Street address and town').fill('1 Made Up Road, Asaba')
  await stepLayout(3)
  await back.click()
  await at(2)
  check(
    (await page.getByLabel('Name of the place').inputValue()) === 'Made Up Pharmacy',
    'Back keeps the answers',
  )
  await next.click()
  await at(3)
  check(
    (await page.getByText('Oshimili South').isVisible()) &&
      (await page.getByLabel('Street address and town').inputValue()) === '1 Made Up Road, Asaba',
    'the address is still there',
  )
  await next.click()

  // Step 4: the phone, and the answers to look over.
  await at(4)
  check(
    await page.getByText('1 Made Up Road, Asaba, Oshimili South, Delta, Nigeria').isVisible(),
    'step 4 shows the whole address',
  )
  check(await button.isDisabled(), 'step 4: Open waits for the phone number')
  await page.getByText('Checked').waitFor()
  await page.getByLabel('Business phone number').fill('0800')
  await button.click()
  await page.getByText('A phone number has 11 digits').waitFor()
  check(sent.length === 0, 'a short phone number is stopped, nothing sent')
  await stepLayout(4)
  await page.getByLabel('Business phone number').fill('+234 800 000 0000')
  await button.click()
  await page.getByText('That did not work. Try again').waitFor()
  open('done')
  await button.click()
  await page.getByText('Choose your PIN').waitFor()
  const last = sent.at(-1)
  check(
    last.person_name === 'Chioma Eze' &&
      last.place === 'pharmacy' &&
      last.place_name === 'Made Up Pharmacy' &&
      last.place_country === 'Nigeria' &&
      last.place_state === 'Delta' &&
      last.place_area === 'Oshimili South' &&
      last.place_address === '1 Made Up Road, Asaba' &&
      last.place_phone === '08000000000',
    'the place is sent as typed, and the PIN comes next',
  )
  check(
    writes.some((one) => /^PATCH .*staff\?id=eq/.test(one) && one.includes('"role":"owner"')),
    'the person becomes the store owner',
  )

  // Paid for one kind: only that one, already chosen.
  const one = await halfWay(browser, { ...setup, only_kind: 'pharmacy' })
  check((await one.page.getByRole('radio').count()) === 1, 'paid for one kind: only that one shows')
  await shot(one.page, '6-one-kind')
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
    await menu.getByText('Admin').waitFor()
    check(
      (await menu.getByText('Medicines').count()) > 0 === wanted,
      `a ${kind}: Medicines ${wanted ? 'is' : 'is not'} in the menu`,
    )
    check(
      (await page.getByRole('button', { name: /Sell|Stock|Reports/ }).count()) > 0 === wanted,
      `a ${kind}: Sell and Stock ${wanted ? 'are' : 'are not'} on Home`,
    )
    if (!wanted) await shot(page, '7-laboratory-home')
  }
}

// ===== 3b. Our place: the admin fills in the address =====
async function ourPlace(browser) {
  const context = await newPhone(browser)
  await signIn(context)
  const page = await context.newPage()
  // A place opened before the setup asked for an address.
  const row = { id: 1, name: 'Made Up Pharmacy', country: 'Nigeria', state: 'Delta' }
  let kept = { ...row, area: null, address: null, phone: null }
  let works = false
  await mockSupabase(page, {
    'rest/v1/places': (req) => {
      if (req.method() === 'GET') return [kept]
      if (!works) return []
      kept = { ...kept, ...JSON.parse(req.postData()) }
      return [{ id: 1 }]
    },
  })
  await page.goto(`${APP}/admin/`)
  await page.getByRole('tab', { name: 'Our place' }).click()
  const save = page.getByRole('button', { name: 'Save' })
  await page.getByLabel('Name of the place').waitFor()
  check(await save.isDisabled(), 'Our place: nothing changed, nothing to save')
  await page.getByLabel('Local government').click()
  await page.getByRole('option', { name: 'Oshimili South' }).click()
  await page.getByLabel('Street address and town').fill('1 Made Up Road, Asaba')
  await page.getByLabel('Business phone number').fill('0800')
  await save.click()
  await page.getByText('A phone number has 11 digits').waitFor()
  await page.getByLabel('Business phone number').fill('+234 800 000 0000')
  await save.click()
  await page.getByText('That was not saved.').waitFor()
  check(kept.address === null, 'Our place: a refused save says so')
  works = true
  await save.click()
  await page.getByText('Saved.').waitFor()
  problems.push(...(await layout(page, '/admin/ our place')))
  await shot(page, '12-our-place')
  await page.reload()
  check(
    (await page.getByLabel('Business phone number').inputValue()) === '08000000000' &&
      (await page.getByText('Oshimili South').isVisible()),
    'Our place: it is still there after a refresh',
  )
}

// ===== 4. Admin access on Staff, and removing yourself =====
async function theAdmin(browser) {
  const context = await newPhone(browser)
  await signIn(context, { role: 'admin', rights: { change_own_role: true } })
  const page = await context.newPage()
  let removed = 'last_admin'
  const saved = []
  await mockSupabase(page, {
    'rpc/invite_staff': (req) => {
      saved.push(JSON.parse(req.postData()))
      return 'invited'
    },
    'rpc/change_staff_access': (req) => {
      saved.push(JSON.parse(req.postData()))
      return removed
    },
  })
  await page.goto(`${APP}/admin/`)
  await page.getByRole('tab', { name: 'Invite' }).click()
  await page.getByLabel('Full name').fill('Bisi Ade')
  await page.getByLabel('Email').fill('bisi@example.com')
  await page.getByRole('radio', { name: /^Admin/ }).click()
  check(
    (await page.getByLabel(/^Admin access too/).count()) === 0,
    'the role Admin needs no admin access tick',
  )
  await page.getByRole('radio', { name: /^Pharmacist/ }).click()
  await page.getByLabel(/^Admin access too/).check()
  await shot(page, '8-invite')
  problems.push(...(await layout(page, '/admin/ invite')))
  await page.getByRole('button', { name: 'Send invitation' }).click()
  await page.waitForFunction(() => document.querySelector('#invite-name')?.value === '')
  check(
    saved[0]?.person_role === 'pharmacist' && saved[0]?.gives_admin === true,
    'a pharmacist is invited with admin access',
  )

  await page.getByRole('tab', { name: 'Staff' }).click()
  await page.locator('button[aria-current]').first().click()
  await page.getByRole('button', { name: 'Change role or access' }).click()
  await page.getByRole('radio', { name: /^Pharmacist/ }).click()
  check(
    await page.getByLabel(/^Admin access too/).isDisabled(),
    'your own admin access cannot be unticked',
  )
  check(
    (await page.getByRole('button', { name: 'Suspend' }).count()) === 0,
    'you cannot suspend yourself',
  )
  await shot(page, '9-myself')
  problems.push(...(await layout(page, '/admin/ myself')))
  const before = saved.length
  await page.getByRole('button', { name: 'Remove myself' }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  check(saved.length === before, 'Cancel removes nobody')
  await page.getByRole('button', { name: 'Remove myself' }).click()
  await page.getByRole('dialog').waitFor()
  await shot(page, '10-remove-myself')
  await page
    .getByLabel(/Your PIN/)
    .first()
    .pressSequentially('1234')
  await page.getByText('A place needs at least one admin.').waitFor()
  check(true, 'the last admin is told why they cannot go')
  removed = 'done'
  await page
    .getByLabel(/Your PIN/)
    .first()
    .pressSequentially('1234')
  await page.getByRole('button', { name: 'Send me a code' }).waitFor()
  check(true, 'after removing yourself you are signed out')
}

// ===== 5. Who may change a role (request 387) =====
const OWNER = {
  id: '00000000-0000-0000-0000-0000000000e2',
  full_name: 'Bisi Ade',
  email: 'bisi@example.com',
  role: 'owner',
  can_admin: true,
  is_active: true,
  revoked_at: null,
}
async function theRoles(browser) {
  const open = async (role, rights, list = []) => {
    const context = await newPhone(browser)
    await signIn(context, { role, rights })
    const page = await context.newPage()
    const writes = await mockSupabase(page, { __staffList: list })
    await page.goto(`${APP}/admin/`)
    return { page, writes }
  }
  const radio = (page, name) => page.getByRole('radio', { name })
  const change = async (page, name) => {
    await page.getByRole('button', { name }).first().click()
    await page.getByRole('button', { name: 'Change role or access' }).click()
  }

  // An admin, in a place that has a store owner.
  const admin = await open('admin', { make_owner: false }, [OWNER])
  await change(admin.page, /Chioma Eze/)
  await admin.page.getByText('You cannot change your own role.').waitFor()
  check((await radio(admin.page, /./).count()) === 0, 'an admin is not offered another role')
  await shot(admin.page, '13-own-role')
  await change(admin.page, /Bisi Ade/)
  await admin.page.getByText('Only a store owner can change a store owner.').waitFor()
  check(
    (await admin.page.getByRole('button', { name: /^(Suspend|Revoke)$/ }).count()) === 0,
    'an admin cannot switch the store owner off',
  )
  await admin.page.getByRole('tab', { name: 'Invite' }).click()
  await radio(admin.page, /^Pharmacist/).waitFor()
  check(
    (await radio(admin.page, /^Store owner/).count()) === 0,
    'an admin is not offered to invite a second store owner',
  )

  // The store owner changes somebody else.
  const owner = await open('owner', {}, [{ ...OWNER, role: 'sales', can_admin: false }])
  await change(owner.page, /Bisi Ade/)
  await radio(owner.page, /^Pharmacist/).click()
  await owner.page.getByText('Receives stock, invites and removes staff').waitFor()
  await radio(owner.page, /^Store owner/).click()
  check(
    (await owner.page.getByLabel(/^Admin access too/).count()) === 0,
    'a store owner needs no admin access tick',
  )
  problems.push(...(await layout(owner.page, '/admin/ the five roles')))
  await shot(owner.page, '14-roles')
  await owner.page.getByRole('button', { name: 'Save changes' }).click()
  await owner.page.getByText('Saved.').waitFor()
  check(
    owner.writes.some((one) => one.includes('"role":"owner"') && one.includes('"can_admin":true')),
    'the store owner makes another',
  )
}

;(async () => {
  const browser = await chromium.launch()
  await Promise.all([
    theCode(browser),
    theRoles(browser),
    theLink(browser),
    thePlace(browser),
    theMenu(browser),
    ourPlace(browser),
    theAdmin(browser),
  ])
  await browser.close()
  for (const problem of problems) console.log('PROBLEM ' + problem)
  console.log(problems.length ? 'SETUP CHECK FAILED' : 'SETUP CHECK PASSED')
  process.exit(problems.length ? 1 : 0)
})().catch((error) => {
  console.error('SETUP CHECK FAILED:', error.message)
  process.exit(1)
})
