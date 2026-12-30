/*
 * app/medicines/_parts/MedicineForm.tsx: the form to add a medicine, add
 * another strength to one, or change a line.
 *
 * Why: plan step 2 (docs/PLAN.md). Every box offers choices first (Rhema's
 * rule, pick never type): the name from the list or Other, the strength from
 * the usual ones or Other, the unit from a list, and the card and pack sizes
 * as quick buttons. A line is a medicine or a supply (request 306); a
 * supply has a size instead of a strength and no card. Sales and the store keeper may add; their line waits for
 * the admin or pharmacist to confirm it, and the form says so.
 *
 * Changing a line also changes its prices (request 374) and takes a wrong
 * barcode off. A new line gets its prices when its stock is received.
 *
 * Never: decide who may save. The database refuses what a person may not do.
 */
'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import Barcodes from './Barcodes'
import styles from './medicines.module.css'
import QuickPick from '@/components/options/QuickPick'
import SearchSelect from '@/components/options/SearchSelect'
import PriceBoxes, { priceProblem, type TypedPrices } from '@/components/prices/PriceBoxes'
import { pricesOf, readPrice, savePrices, sellWays, type SoldAs } from '@/lib/sell/prices'
import { rememberSizes } from '@/lib/stock/count-in'
import {
  COMMON_PER_CARD,
  COMMON_PER_CARTON,
  COMMON_PER_PACK,
  COMMON_SIZES,
  COMMON_STRENGTHS,
  UNITS,
  addMedicine,
  unitWord,
  editMedicine,
  teachBarcode,
  type Medicine,
  type MedicineForm as Form,
  type MedicineKind,
  type MedicineUnit,
} from '@/lib/medicines/medicines'

type Props = {
  client: SupabaseClient
  // Every name already on the list, to pick from, medicines and supplies.
  names: Record<MedicineKind, string[]>
  // Which one a new line starts as (the tab the person is on).
  startKind: MedicineKind
  // Adding another strength: the name is set and cannot change here.
  fixedName?: string
  // Changing a line: its values to start from.
  editing?: Medicine
  manager: boolean
  // May they enter a price? (request 387: prices follow stock)
  pricer: boolean
  // A new line with the barcode that was scanned (request 386).
  barcode?: string | null
  onSaved: (name: string, message: string, kind: MedicineKind, id?: number) => void
  onCancel: () => void
}

// ===== 1. The form =====
export default function MedicineForm({
  client,
  names,
  startKind,
  fixedName,
  editing,
  manager,
  pricer,
  barcode,
  onSaved,
  onCancel,
}: Props) {
  const [kind, setKind] = useState<MedicineKind>(editing?.kind ?? startKind)
  const supply = kind === 'supply'
  const [name, setName] = useState(editing?.name ?? fixedName ?? '')
  const [typingName, setTypingName] = useState(false)
  const [strength, setStrength] = useState(editing?.strength ?? '')
  const [typingStrength, setTypingStrength] = useState(
    Boolean(
      editing?.strength &&
      !COMMON_STRENGTHS.includes(editing.strength) &&
      !COMMON_SIZES.includes(editing.strength),
    ),
  )
  const [unit, setUnit] = useState<MedicineUnit>(
    editing?.unit ?? (startKind === 'supply' ? 'piece' : 'tablet'),
  )
  const [perCard, setPerCard] = useState<number | null>(editing?.per_card ?? null)
  const [perPack, setPerPack] = useState<number | null>(editing?.per_pack ?? null)
  const [perCarton, setPerCarton] = useState<number | null>(editing?.per_carton ?? null)
  const [active, setActive] = useState(editing?.is_active ?? true)
  const before = editing ? pricesOf(editing) : { pack: null, card: null, unit: null }
  const [prices, setPrices] = useState<TypedPrices>({
    pack: before.pack ? String(before.pack) : '',
    card: before.card ? String(before.card) : '',
    unit: before.unit ? String(before.unit) : '',
  })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const ready = name.trim().length >= 2 && !priceProblem(prices)
  const title = editing
    ? `Change ${editing.name}`
    : fixedName
      ? supply
        ? `Another size of ${fixedName}`
        : `Another strength of ${fixedName}`
      : supply
        ? 'Add a supply'
        : 'Add a medicine'

  // Only the prices that are different now. An emptied box takes it away (0).
  function changedPrices(): Partial<Record<SoldAs, number>> {
    return Object.fromEntries(
      (['pack', 'card', 'unit'] as SoldAs[])
        .map((way) => [way, readPrice(prices[way] ?? '') ?? 0] as const)
        .filter(([way, price]) => price !== (before[way] ?? 0)),
    )
  }

  // ===== 2. Save =====
  async function save() {
    setBusy(true)
    setProblem(null)
    const form: Form = {
      name: name.trim(),
      strength: strength.trim(),
      unit,
      kind,
      per_card: supply ? null : perCard,
      per_pack: perPack,
    }
    if (editing) {
      const failed =
        (await editMedicine(client, editing.id, form, active)) ??
        // The carton has its own door in the database. 0 means not known.
        (perCarton === (editing.per_carton ?? null) ||
        (await rememberSizes(client, editing.id, { carton: perCarton ?? 0 }))
          ? null
          : 'The carton size was not saved. Try again.') ??
        (await savePrices(client, editing.id, changedPrices()))
      setBusy(false)
      if (failed) setProblem(failed)
      else onSaved(form.name, 'Saved.', kind)
      return
    }
    const result = await addMedicine(client, form)
    if ('problem' in result) {
      setBusy(false)
      setProblem(result.problem)
      return
    }
    // The medicine is on the list. A barcode that was not kept is scanned again.
    const taught = barcode ? await teachBarcode(client, result.id, barcode) : null
    setBusy(false)
    onSaved(
      form.name,
      (manager
        ? 'Added to the list.'
        : 'Added. It waits for the admin or pharmacist to confirm it.') +
        (taught && typeof taught !== 'string' ? ' The barcode was not kept. Scan it again.' : ''),
      kind,
      result.id,
    )
  }

  // ===== 3. The boxes =====
  return (
    <div className={styles.form}>
      <h3>{title}</h3>
      {barcode ? <p className={styles.muted}>Barcode {barcode} is kept with it.</p> : null}

      {fixedName ? null : (
        <div className={styles.pick} role="group" aria-label="Medicine or supply">
          <span className={styles.pickLabel}>Medicine or supply</span>
          <div className={styles.pickButtons}>
            {(
              [
                ['medicine', 'Medicine'],
                ['supply', 'Supply, e.g. syringe, gloves'],
              ] as const
            ).map(([key, words]) => (
              <button
                key={key}
                type="button"
                className={styles.chip}
                aria-pressed={kind === key}
                onClick={() => {
                  setKind(key)
                  if (!editing) setUnit(key === 'supply' ? 'piece' : 'tablet')
                }}
              >
                {words}
              </button>
            ))}
          </div>
        </div>
      )}

      {fixedName ? null : (
        <div className={styles.field}>
          <label htmlFor="medicine-name">{supply ? 'Supply' : 'Medicine'}</label>
          {typingName || (editing && !fixedName) ? (
            <input
              id="medicine-name"
              className={styles.input}
              placeholder={
                supply ? 'Type the name, e.g. Crepe bandage' : 'Type the name, e.g. Amoxicillin'
              }
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus={!editing}
            />
          ) : (
            <SearchSelect
              id="medicine-name"
              value={name}
              options={names[kind].map((each) => ({ value: each, label: each }))}
              onChange={setName}
              placeholder={supply ? 'Choose a supply' : 'Choose a medicine'}
              onOther={(typed) => {
                setTypingName(true)
                setName(typed)
              }}
            />
          )}
        </div>
      )}

      <div className={styles.field}>
        <label htmlFor="medicine-strength">{supply ? 'Size' : 'Strength'}</label>
        {typingStrength ? (
          <input
            id="medicine-strength"
            className={styles.input}
            placeholder={supply ? 'e.g. 10 cm, 22G, 7.5' : 'e.g. 625 mg, or 125 mg/5 ml'}
            value={strength}
            onChange={(event) => setStrength(event.target.value)}
          />
        ) : (
          <SearchSelect
            id="medicine-strength"
            value={strength}
            options={(supply ? COMMON_SIZES : COMMON_STRENGTHS).map((each) => ({
              value: each,
              label: each,
            }))}
            onChange={setStrength}
            placeholder={supply ? 'Choose the size' : 'Choose the strength'}
            onOther={(typed) => {
              setTypingStrength(true)
              setStrength(typed)
            }}
          />
        )}
      </div>

      <div className={styles.field}>
        <label htmlFor="medicine-unit">Counted in</label>
        <SearchSelect
          id="medicine-unit"
          value={unit}
          options={UNITS.map(([key, words]) => ({ value: key, label: words }))}
          onChange={(value) => setUnit(value as MedicineUnit)}
          placeholder="Choose the unit"
        />
      </div>

      {supply ? null : (
        <QuickPick
          label="How many on a card"
          choices={COMMON_PER_CARD}
          value={perCard}
          onChange={setPerCard}
        />
      )}
      <QuickPick
        label="How many in a pack"
        choices={COMMON_PER_PACK}
        value={perPack}
        onChange={setPerPack}
      />

      {editing ? (
        <QuickPick
          label={`How many ${unitWord(unit, 2)} in a carton`}
          choices={COMMON_PER_CARTON}
          value={perCarton}
          onChange={setPerCarton}
        />
      ) : null}

      {editing && pricer ? (
        <div className={styles.field} role="group" aria-label="Selling price">
          <span className={styles.pickLabel}>Selling price</span>
          <PriceBoxes
            medicine={{ ...editing, unit }}
            ways={sellWays(editing, { card: supply ? null : perCard, pack: perPack }).map(
              (one) => one.way,
            )}
            typed={prices}
            onType={setPrices}
          />
        </div>
      ) : null}
      {editing ? <Barcodes client={client} line={editing} /> : null}

      {editing ? (
        <label className={styles.tick}>
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          In use. Untick to take it off the list for selling; it is never deleted.
        </label>
      ) : null}

      {problem ? <p className={styles.error}>{problem}</p> : null}
      <div className={styles.buttons}>
        <button type="button" className={styles.button} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          onClick={save}
          disabled={busy || !ready}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}
