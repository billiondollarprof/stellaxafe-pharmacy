/*
 * app/stock/in/_parts/FindMedicine.tsx: find the medicine that came in. The
 * pharmacy's own list first, then the big list, in one list: the person does
 * not need to know which is which.
 *
 * Why: request 374 (Anthony, 2026-12-29): "they search for the medicine, and
 * once they enter the expiry date, it means they have it."
 *
 * Never: show the whole list before a letter is typed.
 */
'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from '../../_parts/stock.module.css'
import Icon from '@/components/shell/Icon'
import {
  findGroups,
  groupMedicines,
  unitWord,
  type Medicine,
  type MedicineKind,
} from '@/lib/medicines/medicines'
import { useBigList } from '@/lib/medicines/useBigList'
import type { StockMedicine } from '@/lib/stock/stock'

// A line from the big list goes on the own list only when it is confirmed.
export type Picked = StockMedicine & { fromBigList: boolean }

// More lines than this and a person types another letter instead.
const MOST = 40

export default function FindMedicine({
  client,
  lines,
  onPick,
}: {
  client: SupabaseClient
  lines: Medicine[]
  onPick: (medicine: Picked) => void
}) {
  const router = useRouter()
  const [kind, setKind] = useState<MedicineKind>('medicine')
  const [typed, setTyped] = useState('')
  const big = useBigList(client, typed, kind)
  const groups = useMemo(
    () => groupMedicines(lines.filter((line) => line.is_active && line.kind === kind)),
    [lines, kind],
  )
  const letters = typed.trim()
  const own = letters ? findGroups(groups, letters).flatMap((group) => group.lines) : []
  const found: Picked[] = [
    ...own.slice(0, MOST).map((line) => ({ ...line, fromBigList: false })),
    ...(big.lines ?? []).map((line) => ({ ...line, fromBigList: true })),
  ]

  return (
    <>
      <div className={styles.tabs} role="tablist">
        {(
          [
            ['medicine', 'Medicines'],
            ['supply', 'Supplies'],
          ] as const
        ).map(([key, words]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={kind === key}
            onClick={() => setKind(key)}
          >
            {words}
          </button>
        ))}
      </div>
      <input
        className={styles.input}
        type="search"
        aria-label="Find what came in"
        placeholder={
          kind === 'supply'
            ? 'What came in? Type the first letters'
            : 'Which medicine came in? Type the first letters'
        }
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      {big.problem ? <p className={styles.error}>{big.problem}</p> : null}

      {found.length > 0 ? (
        <div className={styles.list}>
          {found.map((one) => (
            <button
              key={`${one.fromBigList}:${one.id}`}
              type="button"
              className={styles.pickLine}
              onClick={() => onPick(one)}
            >
              <span className={styles.name}>
                <b>{one.name}</b>
                <small>
                  {[one.strength, unitWord(one.unit), one.per_pack && `${one.per_pack} a pack`]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                {one.prescription_only ? (
                  <small className={styles.prescription}>Prescription only</small>
                ) : null}
              </span>
              <span className={styles.arrow}>
                <Icon name="chevron" size={18} />
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {letters.length > 1 && (big.lines || big.problem) ? (
        <div className={styles.notHere}>
          <span className={styles.muted}>
            {found.length === 0 ? 'Nothing found.' : 'Not here?'}
          </span>
          <button
            type="button"
            className={styles.button}
            onClick={() =>
              router.push(
                kind === 'supply' ? '/medicines/?tab=supplies&add=1' : '/medicines/?add=1',
              )
            }
          >
            {kind === 'supply' ? 'Add a new supply' : 'Add a new medicine'}
          </button>
        </div>
      ) : null}
    </>
  )
}
