/*
 * app/medicines/_parts/NewBarcode.tsx: a barcode was scanned that no medicine
 * on the list has yet.
 *
 * Why: request 305: a new barcode is taught once. It is taught while the stock
 * comes in, with the pack in the person's hand.
 *
 * Never: teach it here, with nothing to check it against.
 */
'use client'

import { useRouter } from 'next/navigation'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'

export default function NewBarcode({
  code,
  receiver,
  onClose,
}: {
  code: string
  // May this person receive stock?
  receiver: boolean
  onClose: () => void
}) {
  const router = useRouter()
  return (
    <FloatingWindow
      title="New barcode"
      why={
        receiver
          ? `No medicine on your list has ${code} yet. Receive it in stock once, and the scan opens it from then on.`
          : `No medicine on your list has ${code} yet. The store keeper, the pharmacist or the admin adds it when the stock comes in.`
      }
      onClose={onClose}
    >
      <div className={windowStyles.buttons}>
        <button type="button" className={windowStyles.button} onClick={onClose}>
          Close
        </button>
        {receiver ? (
          <button
            type="button"
            className={`${windowStyles.button} ${windowStyles.primary}`}
            onClick={() => router.push(`/stock/in/?code=${encodeURIComponent(code)}`)}
          >
            Receive stock
          </button>
        ) : null}
      </div>
    </FloatingWindow>
  )
}
