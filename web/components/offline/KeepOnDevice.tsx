/*
 * components/offline/KeepOnDevice.tsx: starts the background script (sw.js),
 * which keeps the app itself on this device.
 *
 * Why: request 389 (Anthony, 2026-12-30): a refresh, or opening the computer in
 * the morning, must work with no internet.
 *
 * Never: start it on a build made by hand ('local'), or it would keep old
 * screens while somebody is working on them.
 */
'use client'

import { useEffect } from 'react'

export default function KeepOnDevice() {
  useEffect(() => {
    if ((process.env.NEXT_PUBLIC_BUILD_ID ?? 'local') === 'local') return
    // Refused (a private window): the app works, with the internet only.
    void navigator.serviceWorker?.register('/sw.js').catch(() => undefined)
  }, [])
  return null
}
