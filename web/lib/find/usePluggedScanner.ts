/*
 * lib/find/usePluggedScanner.ts: a scanner plugged into the computer, or
 * joined to a tablet by Bluetooth.
 *
 * Why: request 305. Such a scanner is a keyboard to the computer: it types the
 * barcode very fast, then presses Enter. So it works with the cursor in the
 * search box or nowhere at all, with nothing to set up.
 *
 * Never: take a code while a window is open or another box is being filled.
 */
'use client'

import { useEffect, useRef } from 'react'
import { checksOut, cleanCode } from './barcode'

// No person types 6 letters with less than this between each (milliseconds).
const FAST = 45
// With the cursor in no box nobody is typing, so a slow computer gets longer.
const SLOW = 250
const LEAST = 6

export function usePluggedScanner(
  box: React.RefObject<HTMLInputElement | null>,
  onCode: (code: string) => void,
) {
  const tell = useRef(onCode)
  useEffect(() => {
    tell.current = onCode
  })

  useEffect(() => {
    let typed = ''
    let last = 0
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const inBox = target === box.current
      const elsewhere = !inBox && target?.closest('input, textarea, select, [contenteditable]')
      if (elsewhere || document.querySelector('[role=dialog]')) {
        typed = ''
        return
      }
      if (event.key === 'Enter') {
        // Typed by hand in the search box: a full product number counts too.
        const byHand = inBox ? (box.current?.value.trim() ?? '') : ''
        const scanned = typed.length >= LEAST && event.timeStamp - last < SLOW ? typed : ''
        typed = ''
        const code = cleanCode(scanned || (checksOut(byHand) ? byHand : ''))
        if (!code) return
        event.preventDefault()
        tell.current(code)
        return
      }
      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return
      typed = event.timeStamp - last < (inBox ? FAST : SLOW) ? typed + event.key : event.key
      last = event.timeStamp
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [box])
}
