/*
 * app/stock/in/_parts/NewCode.tsx: the line over the list while a new barcode
 * waits for its medicine.
 *
 * Why: request 305: a new barcode is taught once ("Which medicine is this?").
 *
 * Never: keep the barcode here. It is kept at Confirm, with the stock.
 */
import styles from './newCode.module.css'
import stock from '../../_parts/stock.module.css'

export default function NewCode({ code, onLeave }: { code: string; onLeave: () => void }) {
  return (
    <div className={styles.newCode} role="status">
      <span>
        <b>New barcode {code}</b>
        <small>Find the medicine it is on. Next time, the scan opens it.</small>
      </span>
      <button type="button" className={stock.button} onClick={onLeave}>
        Leave it
      </button>
    </div>
  )
}
