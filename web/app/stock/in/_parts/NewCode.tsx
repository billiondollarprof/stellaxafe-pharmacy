/*
 * app/stock/in/_parts/NewCode.tsx: what to do with a new barcode, over the
 * list, while it waits for its medicine.
 *
 * Why: request 305: a new barcode is taught once. Request 386 (Anthony,
 * 2026-12-30): "it's not showing how I will be able to add it into the list."
 * A barcode is only a number, so the person says which medicine it is: one
 * already on the list, or a new one.
 *
 * Never: keep the barcode here. It is kept at Confirm, with the stock, or
 * when the new medicine is saved.
 */
import styles from './newCode.module.css'
import stock from '../../_parts/stock.module.css'

export default function NewCode({
  code,
  onAdd,
  onLeave,
}: {
  code: string
  onAdd: () => void
  onLeave: () => void
}) {
  return (
    <div className={styles.newCode} role="status">
      <b>Which medicine is this?</b>
      <p>
        Barcode {code} is new. Find the medicine below and tap it. The app remembers the barcode, so
        next time the scan opens it.
      </p>
      <div>
        <button type="button" className={`${stock.button} ${stock.outline}`} onClick={onAdd}>
          It is not on the list: add it
        </button>
        <button type="button" className={stock.button} onClick={onLeave}>
          Cancel
        </button>
      </div>
    </div>
  )
}
