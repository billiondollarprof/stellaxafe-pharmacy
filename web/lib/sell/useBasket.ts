/*
 * lib/sell/useBasket.ts: the sale being typed. It is kept on this device until
 * it is paid, so a refresh or a look at Stock does not lose it.
 *
 * Why: request 374. One customer may buy 10 things, and nobody types them twice.
 *
 * Never: keep a price here (the list decides it), or change a sale that was
 * sent and got no answer: it may already be sold.
 */
import { useState } from 'react'
import type { Line, PaidBy, SentLine } from './sell'
import type { ReceiptOf } from './receipt'
import type { Change, GivenBy } from './returns'

export type Basket = {
  // Made here once for each sale, so the same sale is never made twice.
  saleKey: string
  lines: Line[]
  // Sent, and no answer came back yet. Kept exactly as it was sent: it may be
  // sold already, and then the store no longer has what it was made from.
  sent: {
    paidBy: PaidBy
    lines: SentLine[]
    receipt: Omit<ReceiptOf, 'number'>
    // How the rest goes back, when this sale is for a returned medicine.
    givenBy?: GivenBy | null
  } | null
  // A returned medicine this sale is changed for (request 390).
  change?: Change | null
}

const fresh = (): Basket => ({ saleKey: crypto.randomUUID(), lines: [], sent: null })

export function useBasket(staffId: string) {
  const place = `pharmacy-sale-${staffId}`
  const [basket, setBasket] = useState<Basket>(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(place) ?? 'null') as Basket | null
      return kept?.saleKey && Array.isArray(kept.lines) ? kept : fresh()
    } catch {
      return fresh()
    }
  })
  function keep(next: Basket) {
    setBasket(next)
    try {
      sessionStorage.setItem(place, JSON.stringify(next))
    } catch {
      // A device that keeps nothing: the sale still works, until a refresh.
    }
  }
  return { basket, keep, clear: () => keep(fresh()) }
}
