---
name: screens
description: Screenshot a screen with made up data, run the thorough layout check at phone, tablet (portrait and landscape) and desktop widths, and press every button with the click-through check. Use after building or changing any screen, before saying it is done (CLAUDE.md section 5).
---

# screens

Nothing is done until it has been used and looked at. This skill does the
looking without a real database, so no patient data can reach a picture.

## Steps

1. **Build and serve the screens build** (fake Supabase address):
   ```
   scripts/screens/serve.sh
   ```
2. **Run the layout check on every screen:**
   ```
   node scripts/overflow-audit.cjs
   ```
   At 320, 360, 390, tablet portrait (820), tablet landscape (1180) and
   desktop (1440) it fails on: anything past the edge, text cut off, a
   heading on more than 2 lines, text on top of other text, a button under
   32 pixels high. When a new screen is built, add it to
   `scripts/screens/screens-list.cjs` first (with `extra` rows if it needs
   data to show). Since 2026-11-02, after the receipt's letterhead was
   squeezed at 320 and the old check could not see it.
2a. **Run the readability check, light and dark:**
   ```
   node scripts/contrast-audit.cjs
   ```
   Every screen in the light look and the dark look; it fails on any text
   below 3 to 1 against what is behind it. Since 2026-11-18 (request 227n:
   "no text or design disappears simply because someone toggles dark
   mode"). A colour that must stay the same in both looks (white words on a
   coloured badge) is a fixed colour, not a token the dark look changes.
2d. **Run the floating window check:**
   ```
   node scripts/window-fit-audit.cjs
   ```
   Each confirmation window (Write off, Discharge, Admit, Disconnect...) must
   fit the screen whole at a small phone, a phone, a phone on its side, a
   tablet and a desktop. Since 2026-12-02 ("everything should be within the
   viewport"). Add each new window to the script.
2e. **Run the speed check** after changing the menu, the shell or a screen's loading:
   ```
   node scripts/speed-check.cjs            # after the app has settled
   SETTLE_MS=0 node scripts/speed-check.cjs   # straight after opening
   ```
   It taps every menu item twice on a slowed phone connection and fails if a
   screen takes longer than 2.5 seconds to show its heading (request 283c).
2f. **Run the security policy check** after adding a screen, an inline script
   or anything that talks to a new address:
   ```
   NEXT_PUBLIC_SUPABASE_URL=http://fake-supabase.local node scripts/headers-finish.mjs
   node scripts/csp-check.cjs
   ```
   It opens every screen under the strict policy the deploy writes (scripts
   only by fingerprint, only the site's own database) and fails if the
   browser refused anything or a screen stayed on the logo (request 284).
2c. **Run the can-it-be-seen check:**
   ```
   node scripts/visible-audit.cjs
   ```
   Each screen's `mustSee` words (in `scripts/screens/screens-list.cjs`)
   must be on the page, not hidden, not zero size, inside the page, at a
   phone and a desktop width. `press` taps a button first. Since 2026-11-19
   (request 227: "check that each button created, each section created can
   be seen"). **Every new button or section goes in `mustSee` in the same
   change that builds it.**
2b. **Press every button with the click-through check:**
   ```
   node scripts/screens/clickthrough.cjs
   ONLY=/admin/ node scripts/screens/clickthrough.cjs   # one area, quick
   ```
   It presses each visible button on a fresh page. It fails if a button
   breaks the page. It lists buttons that changed nothing: read every one;
   only an option that was already chosen is fine.
2c. **Ask what is missing.** Anthony, 2026-11-02: "There are certain
   things that I might not remember to include... you should know that,
   oh, we'll probably need this thing... for easy flow. Without clutter."
   Walk the screen as the person who uses it: is there a way back, a next
   step, a way to undo a mistake, a confirmation that it saved? Add what is
   needed, nothing more.
3. **Walk the new screen through.** Write a short script in the scratchpad
   that uses `scripts/screens/mock.cjs`:
   ```js
   const { chromium } = require('playwright')
   const { signIn, mockSupabase, overflow, shoot } = require('<repo>/scripts/screens/mock.cjs')
   const browser = await chromium.launch()
   const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
   await signIn(context, { role: 'nurse', roomId: 6, medical: true })
   const page = await context.newPage()
   const writes = await mockSupabase(page, { 'rest/v1/allergies': [/* made up rows */] })
   await page.goto('http://127.0.0.1:3100/patients/record/?p=1')
   // click every button, type a wrong value, cancel a form, refresh
   await shoot(page, '<scratchpad>/shots', 'record')
   console.log(writes)            // what each button sent
   console.log(await overflow(page, 'record'))
   ```
   Check `writes`: every control that should save must show a write.
4. **Look at the pictures** with the Read tool, phone and desktop. Judge
   them as somebody who was never told how the screen works.
5. Say what you checked: which controls, which widths, what the overflow
   check said.

## If the skill itself goes wrong

- Every screen "did not load": `npm run verify` (or any build) replaced the
  screens build. Run `scripts/screens/serve.sh` again.

- `serve.sh` stops at the build: read the build error, it is in the code.
- A screen "did not load" in the audit: the mock is missing rows that the
  screen waits for. Add them to `mockSupabase` (or to `extra` in your
  script), not a delay.
- If `mock.cjs` itself is wrong, fix it in the same change and say so.
- Every screen says "Sign in is not set up on this copy of the app", or the
  click-through says every screen "did not load": `npm run verify` (or any
  `next build`) rebuilt `web/out` without the fake Supabase address. Run
  `scripts/screens/serve.sh` again, and run `verify` after these checks,
  not between them (found 2026-12-08).

## Log (newest last)

Each time this skill is improved, add one dated line: what went wrong, and what changed.

- 2026-12-21: log started. Earlier changes are in the git history of this folder.
- 2026-12-29: `node scripts/phone-use-audit.cjs` added, run it with the others: Back goes one step, and no box makes an iPhone zoom in (letters under 16px). Anthony met the Back fault on his phone (request 380; the zoom was his own pinch, and pinching still works); screenshots showed neither.
