/*
 * lib/offline/box.ts: a small box on this device (IndexedDB) for things too
 * big, or too private, for the browser's simple storage: the store's list, and
 * the key that guards the PIN.
 *
 * Why: request 389 (Anthony, 2026-12-30): "even if there's no network, the
 * thing is working immediately."
 *
 * Never: keep a patient's details here. Never crash when the browser refuses:
 * the app then simply keeps nothing.
 */
const NAME = 'pharmacy-offline'
let opening: Promise<IDBDatabase | null> | null = null

function openBox(): Promise<IDBDatabase | null> {
  opening ??= new Promise((done) => {
    try {
      const ask = indexedDB.open(NAME, 1)
      ask.onupgradeneeded = () => ask.result.createObjectStore('kept')
      ask.onsuccess = () => done(ask.result)
      ask.onerror = () => done(null)
    } catch {
      done(null)
    }
  })
  return opening
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (all: IDBObjectStore) => IDBRequest,
): Promise<T | null> {
  const box = await openBox()
  if (!box) return null
  return new Promise((done) => {
    try {
      const all = box.transaction('kept', mode)
      const ask = work(all.objectStore('kept'))
      all.oncomplete = () => done((ask.result as T) ?? null)
      all.onerror = () => done(null)
      all.onabort = () => done(null)
    } catch {
      done(null)
    }
  })
}

export const boxGet = <T>(name: string) => run<T>('readonly', (all) => all.get(name))
export const boxPut = (name: string, value: unknown) =>
  run('readwrite', (all) => all.put(value, name))
export const boxDrop = (name: string) => run('readwrite', (all) => all.delete(name))
