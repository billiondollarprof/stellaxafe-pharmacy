/*
 * scripts/grow-units.mjs: every size measured by the window is divided by
 * --grow (web/app/grow.css, request 369).
 *
 * Why: on a big screen the app grows. A plain 100dvh grows too, and pushes the
 * bottom of the page, such as the Refresh button, off the screen. It looks
 * right on a laptop, so nobody would notice.
 *
 * It also stops the same size written twice in a row with var() in the second:
 * a browser that does not know the second unit then has no size at all, and
 * the starting screen shrank to a band (found by the review, 2026-12-26). Put
 * the second inside @supports.
 *
 * Never: change a file. It only says where.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const faults = []
function look(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) look(path)
    else if (entry.name.endsWith('.css') && entry.name !== 'grow.css') read(path, true)
    else if (entry.name.endsWith('.tsx')) read(path, false)
  }
}
// A comment in a .tsx file starts with // or *, so only quoted sizes count there.
function read(path, css) {
  // Comments become spaces, so the line numbers stay true.
  const text = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (one) =>
    one.replace(/[^\n]/g, ' '),
  )
  const lines = text.split('\n')
  lines.forEach((line, at) => {
    // A question to the browser, not a size.
    if (line.trim().startsWith('@supports')) return
    if (!css && !/['"`].*\d[dsl]?v[whib]/.test(line)) return
    const size = /\d(?:[dsl]?v(?:[whib]|min|max))\b(?! \/ var\(--grow(?:, 1)?\))/g
    for (const found of line.matchAll(size))
      faults.push(`${path}:${at + 1}: ${line.trim()} (${found[0]})`)
    const name = (one) => /^\s*([a-z-]+):/.exec(one ?? '')?.[1]
    if (css && line.includes('var(--grow)') && name(line) && name(line) === name(lines[at - 1]))
      faults.push(`${path}:${at + 1}: ${line.trim()} (twice: put it inside @supports)`)
  })
}
look('web/app')
look('web/components')
if (faults.length) {
  console.error('Divide these by var(--grow), see web/app/grow.css:\n' + faults.join('\n'))
  process.exit(1)
}
console.log('Sizes measured by the window: all divided by --grow.')
