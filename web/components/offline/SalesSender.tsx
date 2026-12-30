/*
 * components/offline/SalesSender.tsx: sends the sales waiting on this device,
 * by itself, when the internet is back.
 *
 * Why: request 389 (Anthony, 2026-12-30): "when internet comes, the system then
 * uploads the log so that it will be in the backend."
 *
 * It sits around every screen, the lock screen too, and sends for everybody
 * signed in on this device, each as themselves: a seller who went home locked
 * out must not leave the evening's sales behind.
 *
 * Never: show anything here (SalesWaiting.tsx does), or send one sale from two
 * windows at once.
 */
'use client'

import { useEffect } from 'react'
import { clientFor } from '@/lib/auth/clients'
import { isConfigured } from '@/lib/auth/config'
import { listAccounts } from '@/lib/auth/device-accounts'
import { noInternet } from '@/lib/offline/within'
import { changeWaiting, dropWaiting, readWaiting, sendWaiting } from '@/lib/sell/waiting'

const EVERY_MS = 20_000

// ===== 1. Everybody's, oldest first. No answer: the rest wait too =====
async function sendAll() {
  // The screen that was sending it was closed half way: it waits like the rest.
  for (const { id } of listAccounts())
    for (const sale of readWaiting(id))
      if (sale.holdUntil && sale.holdUntil <= Date.now())
        changeWaiting(id, sale.saleKey, { holdUntil: 0 })
  if (noInternet()) return
  for (const { id } of listAccounts()) {
    for (const sale of readWaiting(id)) {
      if (sale.refused || sale.holdUntil) continue
      const answer = await sendWaiting(clientFor(id), sale)
      if (answer === 'later') break
      if ('refused' in answer) changeWaiting(id, sale.saleKey, { refused: answer.refused })
      else dropWaiting(id, sale.saleKey)
    }
  }
}

// ===== 2. One window at a time =====
let sending = false
async function sendOnce() {
  if (sending) return
  sending = true
  try {
    if (navigator.locks)
      await navigator.locks.request('pharmacy-sales', { ifAvailable: true }, (mine) =>
        mine ? sendAll() : undefined,
      )
    else await sendAll()
  } finally {
    sending = false
  }
}

// ===== 3. Soon after opening, when the internet is back, and now and then =====
export default function SalesSender() {
  useEffect(() => {
    if (!isConfigured || window.location.pathname.startsWith('/screen')) return
    const go = () => void sendOnce().catch(() => undefined)
    const first = window.setTimeout(go, 2000)
    const timer = window.setInterval(go, EVERY_MS)
    window.addEventListener('online', go)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      window.removeEventListener('online', go)
    }
  }, [])
  return null
}
