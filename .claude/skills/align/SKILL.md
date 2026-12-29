---
name: align
description: Measure that everything on every screen lines up (shared midlines, equal heights, panels of one height, shared edges, even gaps, buttons that look like buttons) at 320, 390, 768 and 1280 in the light and dark looks, and fix what is crooked. Use after building or changing any screen, with the screens skill, before saying it is done (CLAUDE.md section 5), or when Anthony says something looks out of line.
---

# align

The rules are in `docs/rules/LAYOUT.md`. This skill measures them and fixes
what they find. Built 2026-12-11 (request 313), from StellaXafe's working
copy, so both projects measure the same way.

**It keeps improving** (Anthony, 2026-12-11: "that skill should be a skill
that improves also in your repository, so any other session can also take
that up"). When it misses a fault, or flags something that was fine:
1. improve `scripts/align/alignRules.cjs` (and `docs/rules/LAYOUT.md` if a
   rule changes), with a line in the code saying why;
2. make the same change in StellaXafe's copy
   (`scripts/__harness/alignRules.cjs` in billiondollarprof/nwobosi);
3. add a dated line to the Drive's "10 - Layout and alignment" log (folder
   "my agents building reference notes"), and to the log below.

## Steps

1. **Serve the screens build** (made up data only):
   ```
   scripts/screens/serve.sh
   ```
2. **Run the walk** over every screen in `scripts/screens/screens-list.cjs`:
   ```
   node scripts/align-audit.cjs
   ```
   Only the screens you changed, while you work (it takes a while for all):
   ```
   ONLY=/admin/,/lab/ node scripts/align-audit.cjs
   ```
   The whole walk runs once, before the go-live (CLAUDE.md section 5).
3. **A new screen** goes into `screens-list.cjs` (it is already there if the
   `screens` skill was followed). A state only reached by a tap uses
   `press`, like the other checks.
4. **For each fault, look before fixing.** Screenshot the screen at the width
   named and decide: a real fault, or the measurer misreading something?
   A misreading is fixed in `alignRules.cjs`, for every screen, with a line
   saying why (then step "It keeps improving"). Never mark a real fault
   `data-align-skip` to get green.
5. **Fix at the source.** A fault in a shared part (a card style used
   everywhere) is fixed there once. Anything Anthony designed that would
   change in a way he would notice: say what and why in one line, and ask
   first (CLAUDE.md section 3).
6. **Run it again until it passes,** then `npm run verify`, the other screen
   checks (skill `screens`), and screenshots of what changed. **Look at each
   one at 1366 wide as well as on a phone**, and ask: does every box have a
   reason for its width?
7. **Say what you checked:** screens, widths, looks, the faults found and
   what fixed each.

## If the skill itself goes wrong

- "did not load": the screens build is not up, or the screen's `waitFor`
  words changed. Start `scripts/screens/serve.sh`, or fix the entry.
- A whole run is slow (about 90 screens, 8 views each). Use `ONLY` while
  working; the whole walk before saying done.

## Log (newest last)

- 2026-12-11, Rhema: copied from StellaXafe. Two misreadings fixed on the
  first run, for both projects: while a floating window is open, only the
  window is measured (it was compared with a panel of the page behind it);
  and controls are only compared with neighbours in the same panel (a Save
  button at the foot of one card was compared with a row in the card
  beside it, on Admin, Prices).
- 2026-12-11, Rhema, first whole walk (136 faults): two more misreadings
  fixed. A bar that stays put while the page scrolls (the Save bar on the
  consultation) is no longer compared with the panel above it. Gaps are
  measured only between whole boxes, because a row drawn with only a line
  above it has no bottom edge to see (the medicine rows on the Pharmacy
  list, 80 false faults). Left: real faults, listed in `CURRENT.md` under
  request 313 for Anthony's yes.
- 2026-12-23: the whole walk moved from every change to once before the
  go-live.
- 2026-12-26 (request 369): 1920 wide added, because the app grows above laptop size.
- 2026-12-29 (request 379), amaraMED: a new rule, STRETCHED. Four quick
  buttons were 560px wide each on a computer and every check passed, because
  a wide button lines up perfectly. Looking at a phone picture hid it too, so
  step 6 now says: look at every changed screen at 1366 wide, not only the
  phone.
