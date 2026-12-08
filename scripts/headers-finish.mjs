/*
 * scripts/headers-finish.mjs: tightens the security headers in the finished
 * build (web/out/_headers), after "npm run build".
 *
 * Why (request 284, 2026-12-06): two parts of the content security policy
 * (the browser rule saying which code may run and which addresses the page
 * may talk to) can only be filled in once the build exists:
 *   1. connect-src: the page may talk only to THIS site's own Supabase
 *      project, not to any Supabase project (*.supabase.co). The address is
 *      known only at build time (testing and live differ).
 *   2. script-src: 'unsafe-inline' let any script written into the page run.
 *      Now only the inline scripts the build itself wrote may run, each named
 *      by its fingerprint (a sha256 hash of its exact text). A script slipped
 *      in later has a different fingerprint, so the browser refuses it.
 *
 * Each screen gets its own policy with only its own fingerprints, because
 * Cloudflare refuses a _headers line longer than 2000 characters (all the
 * fingerprints on one line came to 2201; found on the first testing deploy).
 * The general rule (/*) carries the home page's fingerprints, which is also
 * the page Cloudflare sends for an unknown address. A screen's own rule
 * removes the general policy ("! Content-Security-Policy") and sets its own.
 *
 * Usage:  node scripts/headers-finish.mjs            (from the repo root)
 *   Reads NEXT_PUBLIC_SUPABASE_URL. Without one it stops with an error,
 *   because a policy with no database address would break every screen.
 *
 * Never: run it before pitch-brand.mjs (that changes the build after it), or
 * loosen the policy to make a feature work without saying why in
 * web/public/_headers. The deploy runs it last, just before uploading.
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const OUT = process.argv[2] ?? join('web', 'out')
const HEADERS = join(OUT, '_headers')
// Cloudflare's own limits for _headers.
const MAX_LINE = 2000
const MAX_RULES = 100

// ===== 1. This site's database address =====
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const host = url.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
if (!/^[a-z0-9.-]+(:\d+)?$/.test(host)) {
  console.error(`headers-finish: NEXT_PUBLIC_SUPABASE_URL is missing or odd: "${url}"`)
  process.exit(1)
}
const secure = url.startsWith('https://')
const connect = secure ? `https://${host} wss://${host}` : `http://${host} ws://${host}`

// ===== 2. The policy as written in web/public/_headers =====
let text = readFileSync(HEADERS, 'utf8')
const lines = text.split('\n')
const at = lines.findIndex(
  (line) => line.trimStart().startsWith('Content-Security-Policy:') && !line.startsWith('#'),
)
const written = at === -1 ? '' : lines[at].split('Content-Security-Policy:')[1].trim()
if (
  !written.includes("script-src 'self' 'unsafe-inline'") ||
  !written.includes("connect-src 'self' https://*.supabase.co wss://*.supabase.co;")
) {
  console.error(
    'headers-finish: the policy in _headers was not in the expected shape. Nothing written.',
  )
  process.exit(1)
}

// A policy allowing only these fingerprints, and only this database.
function policyFor(hashes) {
  return written
    .replace("script-src 'self' 'unsafe-inline'", `script-src 'self' ${hashes.join(' ')}`)
    .replace(
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co;",
      `connect-src 'self' ${connect};`,
    )
}

// ===== 3. Each page and the fingerprints of its inline scripts =====
// Walks every index.html under web/out and hashes the text of each <script>
// that has no src (a src script is a file, allowed by 'self').
function pages(dir) {
  const found = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) found.push(...pages(path))
    else if (name === 'index.html') found.push(path)
  }
  return found
}
function fingerprints(file) {
  const html = readFileSync(file, 'utf8')
  const hashes = new Set()
  for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    hashes.add(`'sha256-${createHash('sha256').update(match[1], 'utf8').digest('base64')}'`)
  }
  return [...hashes].sort()
}
const home = fingerprints(join(OUT, 'index.html'))
if (home.length === 0) {
  console.error('headers-finish: no inline scripts found. Is web/out built?')
  process.exit(1)
}

// ===== 4. Write the general policy and one rule per screen =====
lines[at] = lines[at].replace(written, policyFor(home))
const rules = []
for (const file of pages(OUT)) {
  const folder = relative(OUT, join(file, '..'))
  if (folder === '') continue
  const path = `/${folder.split(sep).join('/')}/`
  rules.push(
    path,
    '  ! Content-Security-Policy',
    `  Content-Security-Policy: ${policyFor(fingerprints(file))}`,
  )
}
text = `${lines.join('\n').trimEnd()}\n\n# Written by scripts/headers-finish.mjs: each screen's own policy.\n${rules.join('\n')}\n`

// ===== 5. Check Cloudflare will take it, then save =====
const longest = Math.max(...text.split('\n').map((line) => line.length))
const ruleCount = text.split('\n').filter((line) => line.startsWith('/')).length
if (longest > MAX_LINE || ruleCount > MAX_RULES || text.includes('*.supabase.co;')) {
  console.error(
    `headers-finish: Cloudflare would refuse this (${ruleCount} rules, longest line ${longest}). Nothing written.`,
  )
  process.exit(1)
}
writeFileSync(HEADERS, text)
console.log(
  `headers-finish: ${rules.length / 3} screens with their own policy; longest line ${longest}; database ${host} only.`,
)
