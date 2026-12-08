/*
 * components/shell/ErrorReporter.tsx: listens, on every screen, for a fault
 * the app did not catch, and passes it to lib/errors/report.ts.
 *
 * Why: request 291 (2026-12-07). See report.ts for exactly what is sent.
 *
 * Never: show anything on the screen, or send anything itself. It only
 * listens; report.ts decides what leaves the phone.
 */
'use client'

import { useEffect } from 'react'
import { reportError } from '@/lib/errors/report'

export default function ErrorReporter() {
  useEffect(() => {
    // A script error ("error") and a failed promise nobody waited for
    // ("unhandledrejection") are the two kinds of fault a page can drop.
    const onError = (event: ErrorEvent) => reportError(event.error ?? event.message)
    const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason)
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return null
}
