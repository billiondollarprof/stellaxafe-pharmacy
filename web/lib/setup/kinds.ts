/*
 * lib/setup/kinds.ts: the five kinds of place, in words, and the parts each
 * one has.
 *
 * Why: Anthony, 2026-12-22 (request 357): "it becomes one app, but on
 * registration, depending on what you choose, that's what you get to see."
 * The setup screen shows these words, and the menu asks hasPart.
 * "Hospital pharmacy" is the name in the Pharmacy Council of Nigeria Act 2022
 * (2026-12-29, he asked for the right term); the laboratory matches it.
 *
 * Never: treat this as the lock. The database holds the same list
 * (private.kind_has) and refuses on its own, whatever the screen shows.
 */

// ===== 1. The kinds, as the setup screen shows them =====
export type Kind = 'pharmacy' | 'clinic_pharmacy' | 'laboratory' | 'clinic_laboratory' | 'hospital'

export const KINDS: { key: Kind; label: string; does: string }[] = [
  { key: 'pharmacy', label: 'Pharmacy shop', does: 'Medicines, stock, orders and sales' },
  {
    key: 'clinic_pharmacy',
    label: 'Hospital pharmacy',
    does: 'Inside a hospital or clinic, with its doctors',
  },
  { key: 'laboratory', label: 'Laboratory', does: 'Tests, results and lab payments' },
  {
    key: 'clinic_laboratory',
    label: 'Hospital laboratory',
    does: 'Inside a hospital or clinic, with its doctors',
  },
  {
    key: 'hospital',
    label: 'Hospital or clinic',
    does: 'Everything, from the front desk to the wards',
  },
]

// ===== 2. What each kind has =====
export type Part = 'medicines' | 'laboratory' | 'doctors' | 'wards'

const PARTS: Record<Kind, Part[]> = {
  pharmacy: ['medicines'],
  clinic_pharmacy: ['medicines', 'doctors'],
  laboratory: ['laboratory'],
  clinic_laboratory: ['laboratory', 'doctors'],
  hospital: ['medicines', 'laboratory', 'doctors', 'wards'],
}

export function hasPart(kind: string | undefined, part: Part): boolean {
  return PARTS[kind as Kind]?.includes(part) ?? false
}
