# Layout: things of the same kind line up

Anthony, 2026-12-10: "align this, shift that" should never have to be said.
Request 313, 2026-12-11: every session checks its own work by itself, and
this check lives in the repository and keeps improving.

The same rules as StellaXafe (`docs/rules/LAYOUT.md` there) and the Drive's
"10 - Layout and alignment". They came from the screens Anthony already
calls neat, and from his alignment fixes here (`docs/DONE.md`, items 101,
124 and 159). Skill `align` measures rules 1 to 6.

## The rules

1. **One line, one midline.** Things side by side on a line share a middle,
   to the pixel: boxes, buttons, switches, selects. A tall item (a name with
   two lines under it) may share a top instead, as the Support switch does on
   a staff card in StellaXafe. Never somewhere in between.
2. **Same kind, same height.** Buttons beside buttons, and a text box beside
   a select or a button, are the same height. Icon buttons are the exception.
3. **Panels side by side are the same height.** Two panels sharing a row
   start and end together. The shorter one stretches; its content stays at
   the top.
4. **Stacked boxes share their edges.** Boxes one under another start at the
   same left edge and end at the same right edge. An indent is a choice and
   is big enough to see (over 6px). A difference of a few pixels is a fault.
5. **Even gaps.** Three or more boxes in a list are spaced evenly. A gap a
   pixel or three different from its neighbours is a fault.
6. **A button always looks like a button.** A button that sends a form or
   adds something has a fill or a ring that stands off the panel behind it,
   in every state. A waiting button (the form not filled yet) is greyed, not
   gone: never bare words.
7. **Same thing, same place.** A label, a switch or an action that appears on
   every card sits in the same spot on every card.
8. **Labels and their values form columns.** Where facts sit as label and
   value (a patient card, a receipt, a details panel), every value starts at
   the same left edge, and figures end at the same right edge. Not yet
   measured by the walk; check it by eye in the screenshots. (From Rhema:
   the patient card facts grouped so they line up, 2026-10-29, and the
   receipt's patient number "a bit drifted", 2026-11-09.)
9. **The header sits on the page's own edges.** The name and buttons in the
   top bar line up with the left and right edges of the page column below
   them. Not yet measured by the walk. (From Rhema, 2026-10-31: "the
   interface is not well balanced on the desktop".)
10. **Nothing is stretched.** A wide screen gives more things side by side,
    not wider things. A button, a tab, a tile or a drop down is about as wide
    as what it holds. The way every StellaXafe app does it:
    - quick buttons and number tiles: 2 across on a phone, 4 across from 760px;
    - tabs: share the width on a phone, 180px each from 760px;
    - the fields of a form: under each other on a phone, 2 side by side from
      760px, 3 from 900px. A form with something to keep an eye on puts it in its own
      column on the left from 1000px;
    - the page stops at 1280px (`--page-width`), and above laptop size the
      whole app grows with the screen instead (`web/app/grow.css`).
    (From amaraMED, 2026-12-29: "that button is too stretched... we are not
    just putting button". Rhema and AmaraGuest already did this.)
11. **A new app starts with all of this.** `grow.css`, `check:grow`, the
    `align` skill with its measurer, and the wide-screen rules are copied
    together. amaraMED was started without them, and that is how its Home came
    out stretched.

## How it is checked

- `node scripts/align-audit.cjs` with the screens build up
  (`scripts/screens/serve.sh`): every screen in
  `scripts/screens/screens-list.cjs`, as its made up person, at 320, 390,
  768, 1280 and 1920 wide, in the light and the dark look. `ONLY=/admin/,/lab/`
  checks some screens only.
- The measurer is `scripts/align/alignRules.cjs`: one function,
  `alignmentFaults(page)`, that any other check can call.
- Each fault is said in plain words: which two things, and by how much.
- Something meant to break a rule is marked `data-align-skip="<why>"`, with
  a reason a person would accept. Hidden, off screen and decorative layers
  are never measured. While a floating window is open, only the window is
  measured (it blocks the page behind it).

- Above laptop size the whole app grows with the screen (`web/app/grow.css`,
  request 369). A size measured by the window is divided by `--grow`;
  `npm run check:grow` stops one that is not.

## Why the numbers

A tolerance of 1px, because the eye catches 2. Edges and gaps only fail on a
near miss (a few pixels), because a big difference is somebody's choice and
a small one is a slip. A fill must stand off the colour behind it by a ratio
of 1.25: StellaXafe's old waiting button, grey #171922 on a #111219 panel,
was there in the code and invisible on the screen.

## Three copies, never drifting

This file and `scripts/align/alignRules.cjs`, StellaXafe's copies, and the
Drive's "10 - Layout and alignment" (folder "my agents building reference
notes"). Whichever changes, the others change in the same turn, with a
dated line in the Drive file's log and in the skill's log.
