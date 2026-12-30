/*
 * components/prices/PriceBoxes.tsx: a box for each price: a pack, a card, a
 * single. Used when stock is received and when a medicine is changed.
 *
 * Why: request 374. A price is different for every medicine, so it is typed,
 * with nothing to pick from.
 *
 * Never: save anything. It hands what was typed back to the form.
 */
import styles from './prices.module.css'
import { readPrice, type SoldAs } from '@/lib/sell/prices'
import { wayWord } from '@/lib/stock/count-in'
import type { StockMedicine } from '@/lib/stock/stock'

export type TypedPrices = Partial<Record<SoldAs, string>>

// Something was typed that is not a price.
export function priceProblem(typed: TypedPrices): boolean {
  return Object.values(typed).some((one) => one.trim() !== '' && readPrice(one) === null)
}

export default function PriceBoxes({
  medicine,
  ways,
  typed,
  onType,
}: {
  medicine: StockMedicine
  ways: SoldAs[]
  typed: TypedPrices
  onType: (typed: TypedPrices) => void
}) {
  return (
    <div className={styles.boxes}>
      {ways.map((way) => {
        const words = typed[way] ?? ''
        const wrong = words.trim() !== '' && readPrice(words) === null
        return (
          <div key={way} className={styles.one}>
            <label htmlFor={`price-${way}`}>1 {wayWord(way, medicine, 1)}</label>
            <span className={styles.money}>
              <i aria-hidden="true">₦</i>
              <input
                id={`price-${way}`}
                inputMode="decimal"
                autoComplete="off"
                maxLength={13}
                aria-invalid={wrong}
                value={words}
                onChange={(event) =>
                  onType({ ...typed, [way]: event.target.value.replace(/[^\d.,]/g, '') })
                }
              />
            </span>
          </div>
        )
      })}
    </div>
  )
}
