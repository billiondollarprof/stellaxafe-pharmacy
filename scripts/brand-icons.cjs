/*
 * scripts/brand-icons.cjs: draws amaraMED's mark and makes every picture of
 * it: the round one the screens show, and the icons of the installed app.
 *
 * Why: Anthony, 2026-12-29 (request 357): "let's go with option A". Two blue
 * arcs, as in the Amara logo, with a cross at the tip and a thin red line
 * round the cross. It is drawn once here, so every size is the same mark.
 *
 * Usage:  node scripts/brand-icons.cjs   (writes into web/public)
 * After a change, raise the ?v= in web/public/manifest.webmanifest and
 * web/app/layout.tsx, so browsers fetch the new pictures.
 *
 * Never: make the cross solid red on white. That is the Red Cross's own sign,
 * and it is protected by law.
 */
const { chromium } = require('playwright')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')

const OUT = join(__dirname, '..', 'web', 'public')

// ===== 1. The mark, on a 512 by 512 square =====
const ON_NAVY = {
  arc: '#4da3ff',
  inner: '#2f6fc4',
  cross: '#ffffff',
  gap: '#0a2a5e',
  red: '#e5383b',
}
const ON_WHITE = {
  arc: '#1f5fd0',
  inner: '#9cc3f5',
  cross: '#0a2a5e',
  gap: '#ffffff',
  red: '#e5383b',
}

// The two arcs.
const OUTER = 'M84 412A276 276 0 0 1 318 126'
const INNER = 'M176 432A196 196 0 0 1 268 256'

// A plus with rounded ends: `reach` from the middle, `wide` across an arm.
const plus = (reach, wide, round, colour) => {
  const [x, y] = [370, 190]
  return `<g fill="${colour}"><rect x="${x - wide / 2}" y="${y - reach}" width="${wide}" height="${reach * 2}" rx="${round}"/><rect x="${x - reach}" y="${y - wide / 2}" width="${reach * 2}" height="${wide}" rx="${round}"/></g>`
}

const mark = (c, scale) => `<g transform="translate(256 256) scale(${scale}) translate(-262 -268)">
<path d="${OUTER}" fill="none" stroke="${c.arc}" stroke-width="46" stroke-linecap="round"/>
<path d="${INNER}" fill="none" stroke="${c.inner}" stroke-width="32" stroke-linecap="round"/>
${plus(92, 88, 26, c.red)}${plus(83, 70, 21, c.gap)}${plus(76, 56, 16, c.cross)}</g>`

const svg = (inside) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${inside}</svg>\n`

// ===== 2. The round ones, for the screens =====
// White for a blue place (the bar, the lock screen, loading), and blue for a
// white place (the sign in card), Anthony, 2026-12-29 (request 381).
writeFileSync(
  join(OUT, 'logo.svg'),
  svg(`<circle cx="256" cy="256" r="256" fill="#fff"/>${mark(ON_WHITE, 0.82)}`),
)
writeFileSync(
  join(OUT, 'logo-blue.svg'),
  svg(`<circle cx="256" cy="256" r="256" fill="#0a2a5e"/>${mark(ON_NAVY, 0.82)}`),
)

// ===== 3. The app icons: name, size, how round the corners, how big the mark =====
const tile = (corner, scale) =>
  svg(`<rect width="512" height="512" rx="${corner}" fill="#0a2a5e"/>${mark(ON_NAVY, scale)}`)
// The arc is cut back round the cross, so the two do not run together.
const badge = `<mask id="cut"><rect width="512" height="512" fill="#fff"/>${plus(96, 96, 28, '#000')}</mask>
<g transform="translate(256 256) scale(1.1) translate(-262 -268)">
<g mask="url(#cut)" fill="none" stroke="#fff" stroke-linecap="round"><path d="${OUTER}" stroke-width="46"/><path d="${INNER}" stroke-width="32"/></g>
${plus(76, 56, 16, '#fff')}</g>`
const ICONS = [
  ['icon-192.png', 192, tile(112, 0.94)],
  ['icon-512.png', 512, tile(112, 0.94)],
  // Android cuts these to its own shape, so the mark stays in the middle.
  ['icon-maskable-512.png', 512, tile(0, 0.74)],
  // iPhone rounds the corners itself.
  ['apple-touch-icon.png', 180, tile(0, 0.9)],
  // The small shape in Android's top bar: white only, on nothing.
  ['badge-96.png', 96, svg(badge)],
]

;(async () => {
  const browser = await chromium.launch()
  for (const [name, size, picture] of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent(
      `<body style="margin:0">${picture.replace('<svg ', '<svg style="display:block;width:100vw;height:100vh" ')}`,
    )
    await page.screenshot({ path: join(OUT, name), omitBackground: true })
    await page.close()
  }
  await browser.close()
  console.log('The mark and its icons are in web/public')
})()
