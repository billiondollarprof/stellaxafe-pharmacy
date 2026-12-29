/* ==========================================================================
   scripts/align/alignRules.cjs: ALIGNMENT RULES, MEASURED IN THE PAGE

   Anthony, 2026-12-10: things of the same kind must line up, so he never
   has to say "align this, shift that". Request 313, 2026-12-11: "always be
   checking what you have done... by yourself", with this skill in the
   repository so every session uses it and it keeps improving.

   Copied from StellaXafe (scripts/__harness/alignRules.cjs, built
   2026-12-11), so both projects measure the same way. When this file
   improves, the change goes to StellaXafe's copy and to the Drive's
   "10 - Layout and alignment" in the same turn, with a dated log line.

   The rules are written out in docs/rules/LAYOUT.md. This file measures
   them on whatever page is open and returns every fault in plain words.
   The walk scripts/align-audit.cjs runs it on every screen.

   What it looks for (numbers in CSS pixels):
     MIDLINE   controls side by side on one line share a midline (1px).
     HEIGHT    buttons side by side, or a box and the button beside it,
               are the same height (1px). Icon buttons are let off.
     PANELS    boxed panels side by side share a top and a bottom (1px). A
               bar that stays put while the page scrolls is left out.
     EDGES     boxes stacked in one column share a left and a right edge.
               Only a near miss counts (over 0.5 and up to 6px apart),
               because a bigger difference is an indent somebody chose.
     GAPS      three or more whole boxes in a list are evenly spaced (a row
               with only a line above it is left out). Again only
               a near miss counts (gaps 1 to 4px apart).
     BUTTONS   a button that sends a form, or adds something ("+ Add"),
               looks like a button in every state, even before the form
               is filled: a border or a fill, never bare words.
     STRETCHED (from 760px wide, request 379) nothing is pulled wider than
               what it holds: two or more equal buttons or tiles in a row,
               each over 400px and mostly empty; a button with its words in
               the middle over 600px; a drop down over 700px.

   Let off: anything hidden, aria-hidden, or inside an element marked
   data-align-skip="<why>". Use that only with a reason a person would
   accept, written in the attribute. Never to get a check green.
   ========================================================================== */

/* Runs inside the browser. Kept as one function so page.evaluate can take
   it whole. */
function measure() {
  const faults = []
  const TOL = 1

  /* A floating window (aria-modal) blocks the page behind it, so while one
     is open only the window is measured (Rhema, 2026-12-11: the window was
     compared with a panel of the page underneath). */
  const modal = [...document.querySelectorAll('[aria-modal="true"]')].pop() || null
  const skippedBase = (el) =>
    Boolean(el.closest('[aria-hidden="true"], [data-align-skip], [hidden], template'))
  const skipped = (el) =>
    skippedBase(el) || (modal !== null && !modal.contains(el) && !el.contains(modal))
  const shown = (el) => {
    if (skipped(el)) return false
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    /* Off screen, like a closed side menu, is not on the page. */
    if (r.right <= 0 || r.left >= innerWidth) return false
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n)
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false
    }
    return true
  }
  const alpha = (c) => {
    if (!c || c === 'transparent') return 0
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return 1
    const parts = m[1].split(/[ ,/]+/).filter(Boolean)
    return parts.length > 3 ? Number(parts[3]) : 1
  }
  const boxed = (el) => {
    const s = getComputedStyle(el)
    const border = ['Top', 'Right', 'Bottom', 'Left'].some(
      (side) => parseFloat(s[`border${side}Width`]) > 0 && alpha(s[`border${side}Color`]) > 0.05,
    )
    const fill =
      alpha(s.backgroundColor) > 0.03 || (s.backgroundImage && s.backgroundImage !== 'none')
    const shadow = s.boxShadow && s.boxShadow !== 'none'
    return border || fill || shadow
  }
  /* What a person sees: a fill only counts as a box when it stands off the
     colour behind it. A dark grey chip on a near black panel is there in
     the code and invisible on the screen. */
  const rgba = (c) => {
    const m = (c || '').match(/rgba?\(([^)]+)\)/)
    if (!m) return [0, 0, 0, 0]
    const p = m[1]
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number)
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
  }
  const over = (top, under) => {
    const a = top[3]
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1)
  }
  const behind = (el) => {
    const chain = []
    for (let n = el.parentElement; n; n = n.parentElement)
      chain.unshift(rgba(getComputedStyle(n).backgroundColor))
    return chain.reduce((acc, c) => over(c, acc), [255, 255, 255, 1])
  }
  const lum = (c) => {
    const f = (v) => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }
  const ratio = (a, b) => {
    const x = lum(a),
      y = lum(b)
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }
  const seenAsBox = (el) => {
    const s = getComputedStyle(el)
    const back = behind(el)
    const fill = over(rgba(s.backgroundColor), back)
    if (s.backgroundImage && s.backgroundImage !== 'none') return true
    if (ratio(fill, back) >= 1.25) return true
    const edge = ['Top', 'Right', 'Bottom', 'Left'].every(
      (side) =>
        parseFloat(s[`border${side}Width`]) > 0 &&
        ratio(over(rgba(s[`border${side}Color`]), fill), fill) >= 1.4,
    )
    const ring = /inset/.test(s.boxShadow || '') && s.boxShadow !== 'none'
    return edge || ring
  }

  const name = (el) => {
    const t = (
      el.getAttribute('aria-label') ||
      el.getAttribute('placeholder') ||
      el.innerText ||
      el.value ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
    const tag = el.tagName.toLowerCase()
    return `${tag}${t ? ` "${t.slice(0, 40)}"` : ''}`
  }
  const textOf = (el) => (el.innerText || el.value || '').replace(/\s+/g, ' ').trim()
  const rect = (el) => el.getBoundingClientRect()
  const mid = (r) => r.top + r.height / 2
  const overlapY = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
  const nested = (a, b) => a.contains(b) || b.contains(a)
  /* A fixed header and the page scrolling under it, or the chat's own
     scrolling box, only meet by chance, so only things that move together
     are compared. */
  const pinnedTo = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const st = getComputedStyle(n)
      if (st.position === 'fixed' || st.position === 'sticky' || /auto|scroll/.test(st.overflowY))
        return n
    }
    return null
  }

  /* The nearest boxed ancestor at least 120px wide: the card or panel a
     control sits in. */
  const panelOf = (el) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (n.getBoundingClientRect().width >= 120 && boxed(n)) return n
    }
    return document.body
  }

  const CONTROL =
    'button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea, [role=switch], [role=button], a[href]'
  const controls = [...document.querySelectorAll(CONTROL)].filter(shown).filter((el) => {
    /* A link inside running text is words, not a control. */
    if (el.tagName === 'A' && !boxed(el)) return false
    /* A control nested in another control is part of it. */
    return !el.parentElement?.closest(CONTROL)
  })
  const isField = (el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)
  const isIcon = (el) => !isField(el) && textOf(el).length <= 2

  /* MIDLINE and HEIGHT: neighbours on one line. */
  const said = new Set()
  const once = (key, text) => {
    if (!said.has(key)) {
      said.add(key)
      faults.push(text)
    }
  }
  for (let i = 0; i < controls.length; i += 1) {
    for (let j = i + 1; j < controls.length; j += 1) {
      const a = controls[i],
        b = controls[j]
      if (nested(a, b) || pinnedTo(a) !== pinnedTo(b)) continue
      /* Only neighbours in the same panel are compared: a button at the
         foot of one card and a row in the card beside it only meet by
         chance (Rhema, 2026-12-11, the Prices tab). */
      if (panelOf(a) !== panelOf(b)) continue
      const ra = rect(a),
        rb = rect(b)
      const [left, right] = ra.left <= rb.left ? [ra, rb] : [rb, ra]
      const gap = right.left - left.right
      if (gap < 0 || gap > 48) continue
      if (overlapY(ra, rb) < 0.6 * Math.min(ra.height, rb.height)) continue
      const off = Math.abs(mid(ra) - mid(rb))
      /* A switch beside a name and two lines under it may sit at the top
         instead (the staff cards in Access). Only when one is over half as
         tall again as the other. */
      const unequal = Math.max(ra.height, rb.height) > 1.5 * Math.min(ra.height, rb.height)
      const topped = unequal && Math.abs(ra.top - rb.top) <= TOL
      if (off > TOL && !topped)
        once(
          `m${i}-${j}`,
          `MIDLINE: ${name(a)} and ${name(b)} sit on one line ${off.toFixed(1)}px apart in the middle`,
        )
      const sameKind =
        (boxed(a) || isField(a)) && (boxed(b) || isField(b)) && !isIcon(a) && !isIcon(b)
      const tall = Math.abs(ra.height - rb.height)
      if (sameKind && tall > TOL)
        once(
          `h${i}-${j}`,
          `HEIGHT: ${name(a)} is ${ra.height.toFixed(0)}px tall and ${name(b)} beside it ${rb.height.toFixed(0)}px`,
        )
    }
  }

  /* PANELS, EDGES, GAPS: boxed children of one parent. */
  const parents = new Set()
  document.querySelectorAll('body *').forEach((el) => {
    if (el.children.length >= 2 && shown(el)) parents.add(el)
  })
  for (const parent of parents) {
    /* A glow or ring laid behind something (absolute, and not clickable)
       is decoration, not a panel. */
    const layer = (k) => {
      const s = getComputedStyle(k)
      return (s.position === 'absolute' || s.position === 'fixed') && s.pointerEvents === 'none'
    }
    const kids = [...parent.children].filter(
      (k) => shown(k) && boxed(k) && !layer(k) && rect(k).width >= 40 && rect(k).height >= 24,
    )
    if (kids.length < 2) continue
    const isCtl = (k) => k.matches(CONTROL)
    const rs = kids.map(rect)
    /* Side by side panels. */
    for (let i = 0; i < kids.length; i += 1) {
      for (let j = i + 1; j < kids.length; j += 1) {
        if (isCtl(kids[i]) || isCtl(kids[j])) continue
        /* A bar that stays put while the page scrolls (the Save bar on the
           consultation) meets the panel above it only by chance (Rhema,
           2026-12-11). */
        if (pinnedTo(kids[i]) !== pinnedTo(kids[j])) continue
        const a = rs[i],
          b = rs[j]
        if (a.width < 120 || b.width < 120) continue
        if (overlapY(a, b) < 0.5 * Math.min(a.height, b.height)) continue
        if (Math.abs(a.top - b.top) > TOL || Math.abs(a.bottom - b.bottom) > TOL) {
          faults.push(
            `PANELS: ${name(kids[i])} and ${name(kids[j])} sit side by side at different heights (${a.height.toFixed(0)}px and ${b.height.toFixed(0)}px, tops ${Math.abs(a.top - b.top).toFixed(0)}px apart)`,
          )
        }
      }
    }
    /* A column: boxes one under another. */
    const order = kids.map((k, i) => ({ k, r: rs[i] })).sort((x, y) => x.r.top - y.r.top)
    const column = order.every((x, i) => i === 0 || x.r.top >= order[i - 1].r.bottom - TOL)
    if (!column) continue
    for (const side of ['left', 'right']) {
      const edges = order.map((x) => x.r[side])
      for (let i = 1; i < edges.length; i += 1) {
        const d = Math.abs(edges[i] - edges[0])
        if (d > 0.5 && d <= 6) {
          faults.push(
            `EDGES: ${name(order[i].k)} starts ${d.toFixed(1)}px off the ${side} edge of ${name(order[0].k)} above it`,
          )
          break
        }
      }
    }
    /* A row drawn with only a line above it has no bottom edge to see,
       so the gap under it cannot be seen either: gaps are measured only
       between whole boxes (Rhema, 2026-12-11, the medicine rows on the
       Pharmacy list and the button under them). */
    const whole = (k) => {
      const s = getComputedStyle(k)
      const sides = ['Top', 'Right', 'Bottom', 'Left'].every(
        (side) => parseFloat(s[`border${side}Width`]) > 0 && alpha(s[`border${side}Color`]) > 0.05,
      )
      const fill =
        alpha(s.backgroundColor) > 0.03 || (s.backgroundImage && s.backgroundImage !== 'none')
      return sides || fill || (s.boxShadow && s.boxShadow !== 'none')
    }
    if (order.length >= 3 && order.every((x) => whole(x.k))) {
      const gaps = order.slice(1).map((x, i) => x.r.top - order[i].r.bottom)
      const spread = Math.max(...gaps) - Math.min(...gaps)
      if (spread >= 1 && spread <= 4)
        faults.push(
          `GAPS: the boxes in ${name(parent).slice(0, 30)} are ${gaps.map((g) => g.toFixed(0)).join(', ')}px apart, nearly but not quite even`,
        )
    }
  }

  /* STRETCHED: wide and mostly empty (amaraMED, 2026-12-29: "that button is
     too stretched... almost no longer looking like" a button). The page may
     be grown on a big screen, so sizes are divided by --grow. */
  const grow = Number(getComputedStyle(document.documentElement).getPropertyValue('--grow')) || 1
  if (innerWidth >= 760) {
    /* How much of its width is words and pictures. */
    const filled = (el) => {
      let used = 0
      const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      while (words.nextNode()) {
        if (!words.currentNode.data.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(words.currentNode)
        used += range.getBoundingClientRect().width
      }
      el.querySelectorAll('svg, img, input, select, canvas').forEach((one) => {
        used += rect(one).width
      })
      return used / rect(el).width
    }
    const wide = (el) => rect(el).width / grow
    for (const parent of parents) {
      const row = [...parent.children].filter(
        (k) => shown(k) && !isField(k) && (k.matches(CONTROL) || boxed(k)) && wide(k) > 400,
      )
      const flat = row.filter((k) => rect(k).height < rect(k).width / 4 && filled(k) < 0.35)
      const mates = flat.filter((k) =>
        flat.some(
          (o) =>
            o !== k &&
            Math.abs(rect(o).top - rect(k).top) <= TOL &&
            Math.abs(rect(o).width - rect(k).width) <= 2,
        ),
      )
      if (mates.length)
        faults.push(
          `STRETCHED: ${mates.map(name).join(', ')} are ${wide(mates[0]).toFixed(0)}px wide each and mostly empty`,
        )
    }
    for (const el of controls) {
      const picks = el.tagName === 'SELECT' || el.getAttribute('aria-haspopup') === 'listbox'
      const middle = el.tagName === 'BUTTON' && getComputedStyle(el).textAlign === 'center'
      if (picks ? wide(el) > 700 : middle && textOf(el) && wide(el) > 600 && filled(el) < 0.35)
        faults.push(`STRETCHED: ${name(el)} is ${wide(el).toFixed(0)}px wide for a few words`)
    }
  }

  /* BUTTONS: a button that sends or adds always looks like one. */
  for (const el of controls) {
    if (el.tagName !== 'BUTTON') continue
    const words = textOf(el)
    const sends = el.type === 'submit' && el.form
    const adds = /^\+\s*\S/.test(words)
    if ((sends || adds) && words.length > 2 && !seenAsBox(el)) {
      faults.push(
        `BUTTONS: ${name(el)} reads as bare words: no border, and its fill hardly stands off the panel${el.disabled ? ' while it waits' : ''}`,
      )
    }
  }
  return faults
}

async function alignmentFaults(page) {
  return page.evaluate(measure)
}

module.exports = { alignmentFaults, measure }
