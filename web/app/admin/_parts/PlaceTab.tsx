/*
 * app/admin/_parts/PlaceTab.tsx: Our place. Its name, address and business
 * phone, for the admin to fill in or put right.
 *
 * Why: receipts print them (request 357, 2026-12-29). A place opened before
 * the setup asked for an address has nowhere else to add it.
 *
 * Never: show what the place is as a choice. That cannot change.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './admin.module.css'
import AddressFields from '@/components/setup/AddressFields'
import Icon from '@/components/shell/Icon'
import { readPlace, savePlace, type PlaceDetails } from '@/lib/admin/place'
import { addressWhole, PHONE_WRONG, phoneDigits } from '@/lib/setup/setup'

export default function PlaceTab({ client }: { client: SupabaseClient }) {
  const [saved, setSaved] = useState<PlaceDetails | null>(null)
  const [place, setPlace] = useState<PlaceDetails | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  // ===== 1. What is saved now =====
  useEffect(() => {
    let here = true
    readPlace(client).then((found) => {
      if (!here) return
      setSaved(found)
      setPlace(found)
      if (!found) setError('Could not load this. Check the internet and open it again.')
    })
    return () => {
      here = false
    }
  }, [client])

  if (!place) return <p className={styles.muted}>{error ?? 'Loading…'}</p>

  const changed = JSON.stringify(place) !== JSON.stringify(saved)
  const whole = place.name.trim().length >= 2 && addressWhole(place) && place.phone.trim() !== ''

  function change(next: Partial<PlaceDetails>) {
    setDone(false)
    setError(null)
    setPlace((now) => now && { ...now, ...next })
  }

  // ===== 2. Save =====
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!place || !changed || !whole || busy) return
    const phone = phoneDigits(place.phone)
    if (!phone) {
      setError(PHONE_WRONG)
      return
    }
    setBusy(true)
    setError(null)
    const next = { ...place, phone, name: place.name.trim(), address: place.address.trim() }
    const problem = await savePlace(client, next)
    setBusy(false)
    if (problem) {
      setError(problem)
      return
    }
    setSaved(next)
    setPlace(next)
    setDone(true)
  }

  // ===== 3. The card =====
  return (
    <form className={styles.card} onSubmit={save}>
      <div className={styles.sectionHead}>
        <i>
          <Icon name="home" size={20} />
        </i>
        <div>
          <b>Our place</b>
          <small>Receipts show this name, address and phone</small>
        </div>
      </div>
      <div className={styles.fields}>
        <div className={styles.field}>
          <label htmlFor="our-name">Name of the place</label>
          <input
            id="our-name"
            className={styles.input}
            maxLength={120}
            value={place.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="our-phone">Business phone number</label>
          <input
            id="our-phone"
            className={styles.input}
            type="tel"
            autoComplete="tel"
            value={place.phone}
            onChange={(event) => change({ phone: event.target.value })}
          />
        </div>
        <AddressFields
          value={place}
          onChange={change}
          fieldClass={styles.field}
          inputClass={styles.input}
        />
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className={styles.good} role="status">
          Saved.
        </p>
      ) : null}
      <div className={styles.buttons}>
        <button
          type="submit"
          className={`${styles.button} ${styles.primary}`}
          disabled={!changed || !whole || busy}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}
