/*
 * web/public/sw.js: the background script (service worker): it keeps the app
 * itself on the device, and shows Call attention alerts.
 *
 * Why: the browser keeps this script ready even when the app is closed.
 *   - Request 389 (Anthony, 2026-12-30): the app must open and sell with no
 *     internet. scripts/offline-files.mjs writes this build's files in here.
 *   - When a push arrives, it shows the notification, and a tap opens the app
 *     (Call attention, Anthony 2026-10-29). If the app is open and on screen,
 *     the floating card and the bell already show the call.
 *
 * Never: keep anything but the app's own files here. No answer from the
 * database, no patient, no sale ever goes in this store.
 */

const BUILD = 'none'
const FILES = []
const STORE = 'pharmacy-app-'
// A weak signal: after this long, the kept copy opens.
const WAIT_MS = 3000

// ===== 1. A new build: keep its files, then take over =====
// A file whose name has its own fingerprint never changes, so one already here
// is copied and costs no data.
async function keepAll() {
  const store = await caches.open(STORE + BUILD)
  const waiting = [...FILES]
  async function next() {
    for (let file = waiting.pop(); file; file = waiting.pop()) {
      const have = file.startsWith('/_next/static/') ? await caches.match(file) : undefined
      const answer = have ?? (await fetch(file, { cache: 'no-cache' }))
      // A missing file is answered with the home page, which is not that file.
      const wrong =
        file.endsWith('.js') && (answer.headers.get('content-type') ?? '').includes('html')
      if (!answer.ok || answer.redirected || wrong) throw new Error(`Not kept: ${file}`)
      await store.put(file, answer)
    }
  }
  await Promise.all([next(), next(), next(), next(), next(), next()])
}
self.addEventListener('install', (event) => {
  self.skipWaiting()
  if (BUILD !== 'none') event.waitUntil(keepAll())
})

// The build before this one stays, for a window still open on it.
async function tidy() {
  const mine = (await caches.keys()).filter((name) => name.startsWith(STORE))
  const older = mine.filter((name) => name !== STORE + BUILD)
  await Promise.all(older.slice(0, -1).map((name) => caches.delete(name)))
  await self.clients.claim()
}
self.addEventListener('activate', (event) => event.waitUntil(tidy()))

// ===== 2. A file of the app is asked for =====
async function kept(path) {
  const newest = await caches.open(STORE + BUILD)
  return (await newest.match(path)) ?? (await caches.match(path))
}
// The internet first, so a new version shows. No internet, or slow: the kept one.
async function freshOrKept(request, path) {
  const have = await kept(path)
  if (!have) return fetch(request)
  let timer
  const slow = new Promise((done) => (timer = setTimeout(done, WAIT_MS)))
  try {
    const answer = await Promise.race([fetch(request), slow])
    return answer && answer.status < 500 ? answer : have
  } catch {
    return have
  } finally {
    clearTimeout(timer)
  }
}
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || BUILD === 'none') return
  const path = url.pathname
  if (path.startsWith('/_next/static/'))
    event.respondWith(kept(path).then((have) => have ?? fetch(request)))
  else if (FILES.includes(path)) event.respondWith(freshOrKept(request, path))
})

// ===== 3. A push arrived: show it, unless the app is on screen =====
self.addEventListener('push', (event) => {
  let message = { title: 'Call attention', body: 'Someone is calling your room', call_id: 0 }
  try {
    message = Object.assign(message, event.data ? event.data.json() : {})
  } catch {
    // Unreadable message: show the plain words above.
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const onScreen = windows.some((w) => w.visibilityState === 'visible' && w.focused)
      if (onScreen) return undefined
      return self.registration.showNotification(message.title, {
        body: message.body,
        // A lab result brings its own tag; a call uses its number.
        tag: message.tag || `attention-${message.call_id}`,
        renotify: true,
        requireInteraction: true,
        // A strong pattern, so it is felt in a pocket (Android only).
        vibrate: [400, 150, 400, 150, 800],
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        data: { url: message.url || '/' },
      })
    }),
  )
})

// ===== 4. The notification was tapped: open the app =====
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // The screen the notification points at, e.g. the patient's record.
      const target = (event.notification.data && event.notification.data.url) || '/'
      const open = windows.find((w) => 'focus' in w)
      if (open) {
        return open.focus().then((focused) => (target !== '/' ? focused.navigate(target) : focused))
      }
      return self.clients.openWindow(target)
    }),
  )
})
