/*
 * app/stock/in/_parts/FindMedicine.tsx: find the medicine that came in. The
 * pharmacy's own list first, then the big list, in one list: the person does
 * not need to know which is which.
 *
 * Why: request 374 (Anthony, 2026-12-29): "they search for the medicine, and
 * once they enter the expiry date, it means they have it."
 *
 * The list is there before a letter is typed, A to Z (request 380): "someone
 * who is new" sees at once that it is full of medicines to pick from. What was
 * typed is kept by the page, so Back from a medicine comes back to it.
 *
 * Scan and Speak are beside the search (request 305).
 *
 * Never: put the big list's thousands here before a letter is typed.
 */
'use client'

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from '../../_parts/stock.module.css'
import FindBar from '@/components/find/FindBar'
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
// How many show before a letter is typed, until "See all".
const FIRST = 30

export type Looking = { kind: MedicineKind; typed: string; all: boolean }
export const START_LOOKING: Looking = { kind: 'medicine', typed: '', all: false }

export default function FindMedicine({
  client,
  lines,
  looking,
  onLook,
  onPick,
  onCode,
}: {
  client: SupabaseClient
  lines: Medicine[]
  looking: Looking
  onLook: (looking: Looking) => void
  onPick: (medicine: Picked) => void
  onCode: (code: string) => void
}) {
  const router = useRouter()
  const { kind, typed, all } = looking
  const big = useBigList(client, typed, kind)
  // Speaking finds both, medicines and supplies.
  const active = useMemo(() => lines.filter((line) => line.is_active), [lines])
  const groups = useMemo(
    () => groupMedicines(active.filter((line) => line.kind === kind)),
    [active, kind],
  )
  const letters = typed.trim()
  const own = findGroups(groups, letters).flatMap((group) => group.lines)
  const most = letters ? MOST : all ? own.length : FIRST
  const found: Picked[] = [
    ...own.slice(0, most).map((line) => ({ ...line, fromBigList: false })),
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
            onClick={() => onLook({ ...looking, kind: key, all: false })}
          >
            {words}
          </button>
        ))}
      </div>
      <FindBar
        label="Find what came in"
        placeholder={
          kind === 'supply'
            ? 'Find a supply: type the first letters'
            : 'Find a medicine: type the first letters'
        }
        typed={typed}
        onType={(words) => onLook({ ...looking, typed: words })}
        lines={active}
        onSaid={(line) => onPick({ ...line, fromBigList: false })}
        onCode={onCode}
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

      {!letters && own.length > most ? (
        <button
          type="button"
          className={`${styles.button} ${styles.wide}`}
          onClick={() => onLook({ ...looking, all: true })}
        >
          See all {own.length.toLocaleString('en-GB')}
        </button>
      ) : null}
      {!letters && own.length === 0 ? (
        <p className={styles.muted}>
          {kind === 'supply' ? 'No supplies on your list yet.' : 'No medicines on your list yet.'}{' '}
          Type a name to find one.
        </p>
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
