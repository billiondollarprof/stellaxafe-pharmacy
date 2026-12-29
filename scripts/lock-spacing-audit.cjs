/*
 * scripts/lock-spacing-audit.cjs: on the lock screen, the red line sits
 * halfway between the name and the tagline, and all of it is in the middle.
 *
 * Why: Anthony, 2026-12-29 (request 378): "I think there's too much gap... we
 * want everything to look very, very planned and intentional."
 *
 * How: a line of text carries empty space that its box does not show, so this
 * measures the painted letters. The words are painted white on black, a
 * picture is taken, and the rows and columns with paint in them are read.
 * The two gaps may differ by 1.5px and each piece may be 1.5px off the middle.
 * Run scripts/screens/serve.sh first. SHOTS=folder keeps a picture of each.
 *
 * Never: pass when it did not find the name, the line and the tagline.
 */
const { chromium } = require('playwright')
const { signIn, mockSupabase } = require('./screens/mock.cjs')

const SIZES = [
  [320, 568, 'small phone'],
  [390, 844, 'phone'],
  [430, 932, 'large phone'],
  [844, 390, 'phone on its side'],
  [820, 1180, 'tablet'],
  [1180, 820, 'tablet on its side'],
  [1366, 768, 'laptop'],
  [1920, 1080, 'large desktop'],
]
const SCALE = 2 // Pictures at twice the size, so half a pixel can be seen.

// White words on black, nothing moving, nothing else on the screen.
const PLAIN = `
  main, main * { animation: none !important; background: #000 !important; box-shadow: none !important; }
  main > *:not(:has(h1)), main svg, main img, main [class*=ring] { visibility: hidden !important; }
  main h1, main p { color: #fff !important; }
  main span[class*=redLine] { background: #fff !important; }`

// Runs in the page: the painted rows, as pieces of [top, bottom, left, right].
async function readPieces(base64) {
  const picture = new Image()
  picture.src = `data:image/png;base64,${base64}`
  await picture.decode()
  const canvas = document.createElement('canvas')
  canvas.width = picture.width
  canvas.height = picture.height
  const pen = canvas.getContext('2d')
  pen.drawImage(picture, 0, 0)
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height)
  const pieces = []
  let piece = null
  for (let y = 0; y < canvas.height; y++) {
    let left = -1
    let right = -1
    for (let x = 0; x < canvas.width; x++) {
      if (data[(y * canvas.width + x) * 4] > 128) {
        if (left < 0) left = x
        right = x
      }
    }
    if (left < 0) {
      piece = null
      continue
    }
    if (!piece) {
      piece = [y, y, left, right]
      pieces.push(piece)
    }
    piece[1] = y
    piece[2] = Math.min(piece[2], left)
    piece[3] = Math.max(piece[3], right)
  }
  return pieces
}

;(async () => {
  const browser = await chromium.launch()
  let bad = 0
  for (const [width, height, label] of SIZES) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: SCALE,
    })
    await signIn(context, { role: 'admin', locked: true })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    await mockSupabase(page, {})
    await page.goto('http://127.0.0.1:3100/lock/')
    await page.locator('main h1[class*=name]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lock-${width}.png` })
    await page.addStyleTag({ content: PLAIN })
    const box = await page.locator('main h1[class*=name]').locator('..').boundingBox()
    const top = Math.max(0, box.y - 4)
    const clip = { x: 0, y: top, width, height: Math.min(height - top, box.height + 8) }
    const shot = await page.screenshot({ clip })
    const pieces = await page.evaluate(readPieces, shot.toString('base64'))
    if (pieces.length !== 3) {
      bad++
      console.log(`WRONG  ${label}: found ${pieces.length} pieces, not name, line and tagline`)
      await context.close()
      continue
    }
    const [name, line, tag] = pieces
    const above = (line[0] - name[1] - 1) / SCALE
    const below = (tag[0] - line[1] - 1) / SCALE
    const off = pieces.map(([, , l, r]) => (l + r + 1) / 2 / SCALE - width / 2)
    const ok = Math.abs(above - below) <= 1.5 && off.every((one) => Math.abs(one) <= 1.5)
    if (!ok) bad++
    console.log(
      `${ok ? 'EVEN  ' : 'UNEVEN'} ${label} ${width}x${height}: above the line ${above}, below ${below}; off the middle ${off.map((o) => o.toFixed(1)).join(', ')}; name ${(name[3] - name[2]) / SCALE} wide, tagline ${(tag[3] - tag[2]) / SCALE}`,
    )
    await context.close()
  }
  await browser.close()
  console.log(bad === 0 ? 'THE LOCK SCREEN WORDS ARE EVEN' : `${bad} UNEVEN`)
  if (bad) process.exit(1)
})()
