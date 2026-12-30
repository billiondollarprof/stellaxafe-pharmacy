/*
 * lib/sell/receipt.ts: what a receipt says, and the same thing as a message.
 *
 * Why: request 374. The paper, the message and the history say one thing.
 *
 * Never: put a customer's name or number in it.
 */
import { wayWord } from '../stock/count-in'
import type { StockMedicine } from '../stock/stock'
import { HOSPITAL_TIME_ZONE } from '../time/zone'
import { naira, type SoldAs } from './prices'
import { PAID_WORDS, type PaidBy } from './sell'

export type ReceiptOf = {
  place: string
  number: number
  when: string
  seller: string
  paidBy: PaidBy
  total: number
  lines: { key: number; name: string; what: string; amount: number }[]
}

// "2 cards at ₦500"
export function soldWords(
  sold: { way: SoldAs; count: number; price: number },
  medicine: Pick<StockMedicine, 'unit'>,
): string {
  return `${sold.count.toLocaleString('en-GB')} ${wayWord(sold.way, medicine as StockMedicine, sold.count)} at ${naira(sold.price)}`
}

export const whenWords = (when: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: HOSPITAL_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(when))

export function receiptText(receipt: ReceiptOf): string {
  return [
    receipt.place,
    `Receipt ${receipt.number}, ${whenWords(receipt.when)}`,
    '',
    ...receipt.lines.map((line) => `${line.name}: ${line.what} = ${naira(line.amount)}`),
    '',
    `Total: ${naira(receipt.total)}`,
    `Paid by ${PAID_WORDS[receipt.paidBy]}. Sold by ${receipt.seller}.`,
  ].join('\n')
}
