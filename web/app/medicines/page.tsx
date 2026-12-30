/*
 * app/medicines/page.tsx: Medicines. The pharmacy's list of medicines, each
 * name a row with an arrow that opens its strengths.
 *
 * Why: plan step 2 (docs/PLAN.md). Selling, stock in and orders all pick
 * from this list, so it comes first. Being on this list does not mean it is in
 * the store: "Add to store" goes to Stock in, where the expiry date and the
 * number do that (Anthony, 2026-12-29: "they don't really click the button to
 * confirm the one they have"). Anybody may add a missing medicine; a line
 * added by sales or the store keeper waits for the admin or pharmacist to
 * confirm the name.
 *
 * Two tabs, Medicines and Supplies (request 306: "So we'll have supplies
 * list"). The starter list has about 1,000 medicines and 200 supplies.
 *
 * Under the pharmacy's own list, a search also looks in the big list of over
 * 9,000 (request 374), and one tap puts a line from it on the own list.
 *
 * Never: delete a medicine. A line that is no longer sold is switched off,
 * so past sales still name it. The database checks every change again.
 */
'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import BigList from './_parts/BigList'
import MedicineForm from './_parts/MedicineForm'
import styles from './_parts/medicines.module.css'
import NewBarcode from './_parts/NewBarcode'
import { cleanCode } from '@/lib/find/barcode'
import FindBar from '@/components/find/FindBar'
import AppShell from '@/components/shell/AppShell'
import Icon from '@/components/shell/Icon'
import { onChange } from '@/lib/live/changes'
import { hasMoved, noteMove, oneStepUp } from '@/lib/nav/back'
import { useRightPage } from '@/lib/auth/routes'
import { useAuth } from '@/lib/auth/session'
import { priceWords } from '@/lib/sell/prices'
import { rightsOf } from '@/lib/auth/rights'
import {
  canManage,
  confirmMedicine,
  findByBarcode,
  findGroups,
  groupMedicines,
  lineState,
  lineWords,
  loadMedicines,
  type Medicine,
  type MedicineKind,
} from '@/lib/medicines/medicines'

// ===== 1. What the form is doing, when it is open =====
type FormState =
  { kind: 'new' } | { kind: 'strength'; name: string } | { kind: 'change'; line: Medicine } | null

// The small word after a line that is not settled yet.
const STATE_WORDS = {
  off: ['Off the list', styles.tagGrey],
  pending: ['Waiting to be confirmed', styles.tagAmber],
} as const

function Medicines() {
  const auth = useAuth()
  useRightPage(auth.status, '/medicines/')
  const { client, staff: me } = auth
  const manager = canManage(me?.role, me?.can_admin)
  const receiver = rightsOf(me).restock

  const [lines, setLines] = useState<Medicine[] | null>(null)
  const [failed, setFailed] = useState(false)
  // The tab is kept in the address (?tab=supplies), so a refresh opens it.
  const router = useRouter()
  const params = useSearchParams()
  const tab: MedicineKind = params.get('tab') === 'supplies' ? 'supply' : 'medicine'
  const setTab = (kind: MedicineKind) =>
    router.replace(kind === 'supply' ? '/medicines/?tab=supplies' : '/medicines/')
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  // The form is a step of its own, kept in the address, so Back closes it
  // (request 380). Stock in sends somebody here with ?add=1 when a medicine
  // is on no list.
  const changing = lines?.find((line) => line.id === Number(params.get('change')))
  const strengthOf = params.get('strength')
  const form: FormState = params.get('add')
    ? { kind: 'new' }
    : strengthOf
      ? { kind: 'strength', name: strengthOf }
      : changing
        ? { kind: 'change', line: changing }
        : null
  const openedHere = useRef(false)
  function openForm(step: 'add' | 'strength' | 'change', which: string) {
    setMessage(null)
    noteMove()
    openedHere.current = form ? openedHere.current : true
    const asked = new URLSearchParams(tab === 'supply' ? { tab: 'supplies' } : {})
    asked.set(step, which)
    // One form after another is still one step.
    if (form) router.replace(`/medicines/?${asked}`)
    else router.push(`/medicines/?${asked}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function closeForm() {
    if (hasMoved()) router.back()
    else router.replace(oneStepUp('/medicines/', window.location.search))
    openedHere.current = false
  }
  const [message, setMessage] = useState<string | null>(null)
  // A scanned barcode that no medicine has yet.
  const [newCode, setNewCode] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  // ===== 2. Load the list once, and again after each change =====
  const reload = useCallback(async () => {
    if (!client) return
    try {
      setLines(await loadMedicines(client))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [client])

  useEffect(() => {
    if (auth.status !== 'ready') return
    const timer = window.setTimeout(reload, 0)
    const stop = client ? onChange(client, 'records', () => void reload()) : undefined
    return () => {
      window.clearTimeout(timer)
      stop?.()
    }
  }, [auth.status, reload, client])

  const groups = useMemo(
    () => ({
      medicine: groupMedicines((lines ?? []).filter((line) => line.kind !== 'supply')),
      supply: groupMedicines((lines ?? []).filter((line) => line.kind === 'supply')),
    }),
    [lines],
  )
  const found = useMemo(() => findGroups(groups[tab], typed), [groups, tab, typed])
  const supplies = tab === 'supply'
  const waiting = useMemo(
    () => (lines ?? []).filter((line) => line.is_active && line.status === 'pending'),
    [lines],
  )

  if (auth.status !== 'ready' || !client || !me) return null

  // ===== 3. After a save: read the list again and open that medicine =====
  async function saved(name: string, words: string, kind: MedicineKind) {
    // Back to the list the form was opened from; a new line on the other tab
    // opens that tab.
    if (openedHere.current && kind === tab) closeForm()
    else setTab(kind)
    setTyped('')
    setProblem(null)
    setMessage(words)
    await reload()
    setOpen(name.trim().toLowerCase())
  }

  // Scanned or spoken (request 305): that medicine, with its strengths open.
  function show(line: Medicine) {
    setMessage(null)
    if (line.kind !== tab) setTab(line.kind)
    setTyped(line.name)
    setOpen(line.name.trim().toLowerCase())
  }

  async function confirm(line: Medicine) {
    if (!client) return
    setMessage(null)
    const failedWords = await confirmMedicine(client, line.id)
    if (failedWords) setProblem(failedWords)
    else {
      setProblem(null)
      setMessage(`${line.name} confirmed.`)
      await reload()
    }
  }

  // One line of a medicine, with its buttons.
  function lineRow(line: Medicine, showName: boolean) {
    const state = lineState(line)
    return (
      <div key={line.id} className={styles.line}>
        <span className={styles.lineText}>
          {showName ? <b>{line.name} </b> : null}
          <span className={styles.sizes}>{lineWords(line)}</span>
          {priceWords(line) ? <small className={styles.price}>{priceWords(line)}</small> : null}
          {state ? (
            <span className={`${styles.tag} ${STATE_WORDS[state][1]}`}>
              {STATE_WORDS[state][0]}
            </span>
          ) : null}
          {line.prescription_only ? (
            <small className={styles.prescription}>Prescription only</small>
          ) : null}
        </span>
        {manager ? (
          <button
            type="button"
            className={`${styles.button} ${styles.small}`}
            onClick={() => openForm('change', String(line.id))}
          >
            Change
          </button>
        ) : null}
        {manager && state === 'pending' ? (
          <button
            type="button"
            className={`${styles.button} ${styles.small}`}
            onClick={() => void confirm(line)}
          >
            Confirm
          </button>
        ) : null}
        {receiver && line.is_active ? (
          <button
            type="button"
            className={`${styles.button} ${styles.small} ${styles.primary}`}
            aria-label={`Add ${line.name} ${line.strength ?? ''}`.trim() + ' to store'}
            onClick={() => router.push(`/stock/in/?medicine=${line.id}`)}
          >
            Add to store
          </button>
        ) : null}
      </div>
    )
  }

  // ===== 4. The page =====
  return (
    <AppShell>
      <div className={styles.page}>
        <div className={styles.top}>
          <h2>Medicines</h2>
          {form ? null : (
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              onClick={() => openForm('add', '1')}
            >
              {supplies ? 'Add a supply' : 'Add a medicine'}
            </button>
          )}
        </div>

        {message ? <p className={styles.good}>{message}</p> : null}
        {problem ? <p className={styles.error}>{problem}</p> : null}

        {form ? (
          <div className={styles.card}>
            <MedicineForm
              key={params.toString()}
              client={client}
              names={{
                medicine: groups.medicine.map((group) => group.name),
                supply: groups.supply.map((group) => group.name),
              }}
              startKind={tab}
              fixedName={form.kind === 'strength' ? form.name : undefined}
              editing={form.kind === 'change' ? form.line : undefined}
              manager={manager}
              pricer={receiver}
              barcode={form.kind === 'new' ? cleanCode(params.get('code') ?? '') : null}
              onSaved={(name, words, kind, id) =>
                // Scanned in Receive stock: go back there with it open. The
                // price was missing in a sale: back to that sale.
                params.get('code') && id && receiver
                  ? router.replace(`/stock/in/?medicine=${id}`)
                  : params.get('from') === 'sell' && hasMoved()
                    ? router.back()
                    : void saved(name, words, kind)
              }
              onCancel={closeForm}
            />
          </div>
        ) : null}

        {manager && waiting.length > 0 && !form ? (
          <div className={styles.card}>
            <h3>Waiting for your confirm ({waiting.length})</h3>
            <p className={styles.muted}>
              Added by sales or the store keeper. Check each one, then confirm.
            </p>
            {waiting.map((line) => lineRow(line, true))}
          </div>
        ) : null}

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
              aria-selected={tab === key}
              onClick={() => {
                setTab(key)
                setOpen(null)
              }}
            >
              {words} ({groups[key].length})
            </button>
          ))}
        </div>

        <FindBar
          label={supplies ? 'Find a supply' : 'Find a medicine'}
          placeholder={
            supplies
              ? 'Find a supply: type the first letters'
              : 'Find a medicine: type the first letters'
          }
          typed={typed}
          onType={setTyped}
          lines={lines ?? []}
          onSaid={show}
          onCode={(code) => {
            const known = findByBarcode(lines ?? [], code)
            if (known) show(known)
            else setNewCode(code)
          }}
        />

        {failed ? (
          <p className={styles.error}>The list could not be read. Check the internet.</p>
        ) : null}
        {lines === null && !failed ? <p className={styles.muted}>Loading…</p> : null}
        {lines && found.length === 0 ? (
          <p className={styles.muted}>
            {typed.trim()
              ? 'Not on your list yet.'
              : supplies
                ? 'No supplies yet.'
                : 'No medicines yet.'}
          </p>
        ) : null}

        <div className={styles.list}>
          {found.map((group) => {
            const key = group.name.toLowerCase()
            const isOpen = open === key
            const count = group.lines.length
            return (
              <div key={key} className={styles.group}>
                <button
                  type="button"
                  className={styles.groupHead}
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : key)}
                >
                  <span className={styles.groupName}>
                    <b>{group.name}</b>
                    {/* Seen without opening it, when every strength is one. */}
                    {!isOpen && group.lines.every((line) => line.prescription_only) ? (
                      <small className={styles.prescription}>Prescription only</small>
                    ) : null}
                  </span>
                  <small>
                    {supplies
                      ? count === 1
                        ? '1 size'
                        : `${count} sizes`
                      : count === 1
                        ? '1 strength'
                        : `${count} strengths`}
                  </small>
                  <span className={styles.arrow}>
                    <Icon name="chevron" size={18} />
                  </span>
                </button>
                {isOpen ? (
                  <div className={styles.lines}>
                    {group.lines.map((line) => lineRow(line, false))}
                    <div className={styles.buttons}>
                      <button
                        type="button"
                        className={`${styles.button} ${styles.small}`}
                        onClick={() => openForm('strength', group.name)}
                      >
                        {supplies ? 'Add another size' : 'Add another strength'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>

        {lines ? (
          <BigList
            client={client}
            typed={typed}
            kind={tab}
            toStore={receiver}
            onAdded={(name, id) =>
              receiver
                ? router.push(`/stock/in/?medicine=${id}`)
                : void saved(name, `${name} is on your list.`, tab)
            }
          />
        ) : null}
        {newCode ? (
          <NewBarcode code={newCode} receiver={receiver} onClose={() => setNewCode(null)} />
        ) : null}
      </div>
    </AppShell>
  )
}

// The address is read in the browser, so the page waits for it.
export default function MedicinesPage() {
  return (
    <Suspense fallback={null}>
      <Medicines />
    </Suspense>
  )
}
