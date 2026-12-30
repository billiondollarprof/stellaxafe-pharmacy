/*
 * scripts/offline-files.mjs: after a build, tells the background script (sw.js)
 * which files make up the app, so a device can keep them and open the app with
 * no internet (request 389).
 *
 * It writes the build's id and the list into web/out/sw.js. The file is then
 * different for each build, and that is how a browser knows to fetch the new
 * one.
 *
 * Usage: part of "npm run build". Stops the build if anything is missing.
 *
 * Never: put anything but the app's own files in the list.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('../web/out', import.meta.url))
const NOT_KEPT = new Set(['_headers', 'sw.js', 'version.json', 'robots.txt', '404.html'])

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [relative(OUT, path).split(sep).join('/')]
  })
}

const files = walk(OUT)
  .filter((one) => !NOT_KEPT.has(one) && !/^(404|_not-found)\//.test(one) && !one.endsWith('.map'))
  // A screen is asked for by its address, not by its file.
  .map((one) => '/' + one.replace(/(^|\/)index\.html$/, '$1'))
  .sort()
const build = JSON.parse(readFileSync(join(OUT, 'version.json'), 'utf8')).build
const path = join(OUT, 'sw.js')
const words = readFileSync(path, 'utf8')
const done = words
  .replace("const BUILD = 'none'", `const BUILD = ${JSON.stringify(build)}`)
  .replace('const FILES = []', `const FILES = ${JSON.stringify(files)}`)
if (
  !build ||
  !files.includes('/sell/') ||
  !done.includes('const FILES = ["') ||
  !done.includes('const BUILD = "')
) {
  console.error('offline-files: sw.js or the build is not in the expected shape.')
  process.exit(1)
}
writeFileSync(path, done)
console.log(`offline-files: ${files.length} files of build ${build} can be kept on a device.`)
