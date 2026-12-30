/*
 * scripts/align-audit.cjs: everything lines up, measured on every screen.
 *
 * Why: Anthony, 2026-12-10: things of the same kind must line up, so he
 * never has to say "align this, shift that". Request 313, 2026-12-11: "I
 * also want you to always be checking what you have done... by yourself.
 * And that skill should be a skill that improves also in your repository,
 * so any other session can also take that up."
 *
 * What it does: opens every screen in scripts/screens/screens-list.cjs, as
 * the right made up person, at 320, 390, 768, 1280 and 1920 wide, in the light
 * and the dark look, presses what the screen says to press first, then
 * measures the rules in docs/rules/LAYOUT.md with scripts/align/alignRules.cjs.
 * Every fault is one plain line: which screen, which width and look, which
 * two things, and by how much.
 *
 * Run with the screens build up (scripts/screens/serve.sh). Skill: align.
 * Only some screens: ONLY=/admin/ node scripts/align-audit.cjs
 *
 * Never: point it at the live site, or use real people's details. Never
 * mark a real fault data-align-skip to get green.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase, showScreen } = require('./screens/mock.cjs')
const { alignmentFaults } = require('./align/alignRules.cjs')
const list = require('./screens/screens-list.cjs')

// ===== 1. Which screens, widths and looks =====
const APP = process.env.APP_URL || 'http://127.0.0.1:3100'
// ONLY= is read by the list itself, the same for every check.
// PART=1/2 checks the first of 2 shares, so 2 can run side by side and still
// check every screen once between them.
const [part, parts] = (process.env.PART || '1/1').split('/').map(Number)
const SCREENS = (list.SCREENS || list).filter((_, place) => place % parts === part - 1)
const WIDTHS = [320, 390, 768, 1280, 1920]
const LOOKS = ['light', 'dark']

// ===== 2. Open one screen as its person, in one look, at one width =====
async function open(browser, screen, width, look) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  await signIn(context, {
    role: screen.role ?? 'admin',
  })
  await context.addInitScript((chosen) => {
    try {
      localStorage.setItem('pharmacy-theme', chosen)
    } catch {}
  }, look)
  const page = await context.newPage()
  await mockSupabase(page, screen.extra ?? {})
  await showScreen(page, screen, APP + screen.path)
  // Let fades and slides finish before measuring.
  await page.waitForTimeout(600)
  return { context, page }
}

// ===== 3. Walk them all, and say every fault once =====
;(async () => {
  const browser = await chromium.launch()
  const faults = []
  let measured = 0
  // Four screens at a time, so the whole walk stays quick.
  const waiting = [...SCREENS]
  async function walk() {
    for (let screen = waiting.shift(); screen; screen = waiting.shift()) {
      const who = screen.role ? ` (${screen.role})` : ''
      const label = `${screen.path}${who}${screen.press ? ` after "${screen.press}"` : ''}`
      // The same fault at every width and look is said once, with where.
      const seen = new Map()
      for (const look of LOOKS) {
        for (const width of WIDTHS) {
          let opened
          try {
            opened = await open(browser, screen, width, look)
          } catch (error) {
            faults.push(`${label} at ${width} ${look}: ${error.message}`)
            continue
          }
          measured += 1
          for (const fault of await alignmentFaults(opened.page)) {
            const where = seen.get(fault) ?? []
            where.push(`${width} ${look}`)
            seen.set(fault, where)
          }
          await opened.context.close()
        }
      }
      for (const [fault, where] of seen) faults.push(`${label} at ${where.join(', ')}: ${fault}`)
    }
  }
  await Promise.all([walk(), walk(), walk(), walk()])
  await browser.close()

  if (faults.length) {
    console.log(`ALIGN AUDIT FAILED: ${faults.length} faults`)
    for (const fault of faults) console.log(`  ${fault}`)
    process.exit(1)
  }
  console.log(
    `Align audit passed: ${SCREENS.length} screens, ${measured} views (5 widths, light and dark): everything lines up.`,
  )
})()
