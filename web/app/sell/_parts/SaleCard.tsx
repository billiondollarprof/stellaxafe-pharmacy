/*
 * app/sell/_parts/SaleCard.tsx: what this customer is buying, and the total.
 *
 * Why: request 374. The seller sees the whole sale before taking the money.
 *
 * Never: let a sale that was sent and got no answer be changed. It may be sold.
 */
import styles from './sell.module.css'
import Icon from '@/components/shell/Icon'
import { naira } from '@/lib/sell/prices'
import { soldWords, type ReceiptOf } from '@/lib/sell/receipt'
import { totalOf, type Line, type Priced } from '@/lib/sell/sell'
import { expiryWords } from '@/lib/stock/stock'

export default function SaleCard({
  lines,
  priced,
  sent,
  onRemove,
  onPay,
}: {
  lines: Line[]
  // The same lines at today's prices, in the same order. Null: it cannot be sold now.
  priced: (Priced | null)[]
  // Sent with no answer yet: shown as it was sent, and nothing can change.
  sent: Omit<ReceiptOf, 'number'> | null
  onRemove: (key: number) => void
  onPay: () => void
}) {
  const good = priced.filter((one) => one !== null)
  if (sent)
    return (
      <div className={`${styles.card} ${styles.sale}`}>
        <h3>This sale is not finished</h3>
        <p className={styles.muted}>No answer came back. Finish it: it is never sold twice.</p>
        <ul className={styles.lines}>
          {sent.lines.map((line) => (
            <li key={line.key}>
              <span className={styles.name}>
                <b>{line.name}</b>
                <small>{line.what}</small>
              </span>
              <span className={styles.amount}>{naira(line.amount)}</span>
            </li>
          ))}
        </ul>
        <p className={styles.total}>
          <span>Total</span>
          <span>{naira(sent.total)}</span>
        </p>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onPay}>
          Finish this sale
        </button>
      </div>
    )
  return (
    <div className={`${styles.card} ${styles.sale}`}>
      <h3>This sale</h3>
      {lines.length === 0 ? (
        <p className={styles.muted}>Nothing yet. Find a medicine and tap it.</p>
      ) : (
        <ul className={styles.lines}>
          {lines.map((line, index) => {
            const one = priced[index]
            const name = one
              ? `${one.one.medicine.name} ${one.one.medicine.strength ?? ''}`.trim()
              : 'A medicine'
            return (
              <li key={line.key}>
                <span className={styles.name}>
                  <b>{name}</b>
                  {one ? (
                    <>
                      <small>
                        {soldWords(
                          { way: line.way, count: line.count, price: one.price },
                          one.one.medicine,
                        )}
                      </small>
                      <small>
                        {line.take.map((each) => expiryWords(each.expires_on)).join(', ')}
                      </small>
                    </>
                  ) : (
                    <small>It cannot be sold like this now. Take it out.</small>
                  )}
                </span>
                {one ? <span className={styles.amount}>{naira(one.amount)}</span> : null}
                <button
                  type="button"
                  className={styles.off}
                  aria-label={`Take out ${name}`}
                  onClick={() => onRemove(line.key)}
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {lines.length > 0 ? (
        <>
          <p className={styles.total}>
            <span>Total</span>
            <span>{naira(totalOf(good))}</span>
          </p>
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            disabled={good.length !== lines.length}
            onClick={onPay}
          >
            Take the money
          </button>
        </>
      ) : null}
    </div>
  )
}
