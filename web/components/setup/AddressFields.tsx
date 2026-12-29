/*
 * components/setup/AddressFields.tsx: the country, the state, the local
 * government and the street address of a place.
 *
 * Why: Anthony, 2026-12-29 (request 357): receipts print the full address.
 * The setup asks for it, and the admin can change it later on Our place, so
 * both use these four boxes. The app opens in Nigeria only today; a country
 * is added here when its states, phone numbers and money are ready.
 *
 * Never: keep a local government of another state after the state changes.
 */
'use client'

import SearchSelect from '@/components/options/SearchSelect'
import { localGovernments } from '@/lib/setup/local-governments'
import { STATES, type Address } from '@/lib/setup/setup'

const COUNTRIES = ['Nigeria']
const asOptions = (names: string[]) => names.map((one) => ({ value: one, label: one }))

export default function AddressFields({
  value,
  onChange,
  fieldClass,
  inputClass,
}: {
  value: Address
  onChange: (next: Address) => void
  fieldClass: string
  inputClass?: string
}) {
  return (
    <>
      <div className={fieldClass}>
        <label htmlFor="place-country">Country</label>
        <SearchSelect
          id="place-country"
          value={value.country}
          options={asOptions(COUNTRIES)}
          onChange={(country) => onChange({ ...value, country })}
        />
      </div>
      <div className={fieldClass}>
        <label htmlFor="place-state">State</label>
        <SearchSelect
          id="place-state"
          value={value.state}
          options={asOptions(STATES)}
          onChange={(state) =>
            onChange({ ...value, state, area: state === value.state ? value.area : '' })
          }
          placeholder="Choose the state"
        />
      </div>
      {value.state ? (
        <div className={fieldClass}>
          <label htmlFor="place-area">Local government</label>
          <SearchSelect
            // A new state is a new list, closed.
            key={value.state}
            id="place-area"
            value={value.area}
            options={asOptions(localGovernments(value.state))}
            onChange={(area) => onChange({ ...value, area })}
            placeholder="Choose the local government"
          />
        </div>
      ) : null}
      <div className={fieldClass}>
        <label htmlFor="place-address">Street address and town</label>
        <input
          id="place-address"
          className={inputClass}
          autoComplete="street-address"
          placeholder="e.g. 12 Market Road, Rumuola"
          maxLength={300}
          value={value.address}
          onChange={(event) => onChange({ ...value, address: event.target.value })}
        />
      </div>
    </>
  )
}
