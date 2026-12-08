/*
 * lib/brand/brand.ts: the app's name and mark, in one place.
 *
 * Why: every screen takes the name from here, so it is changed once. The
 * app is StellaXafe Pharmacy (Anthony, 2026-12-07: "pharmacy.stellaxafe.com
 * ... everything just belongs to StellaXafe"). Each pharmacy's own name
 * comes from the database (the signed in person's pharmacy), not from here.
 *
 * Never: put a pharmacy's or a customer's details in here.
 */

// ===== 1. The shape =====
export type Brand = {
  key: string
  // "StellaXafe Pharmacy": the tab, the app name, the alt text.
  name: string
  // "Pharmacy": the installed app's short name and the install words.
  short: string
  // Letters in a circle as the mark.
  initials: string | null
  // An address line for printouts; empty leaves it out.
  address: string
}

// ===== 2. The one in use =====
export const BRAND: Brand = {
  key: 'pharmacy',
  name: 'StellaXafe Pharmacy',
  short: 'Pharmacy',
  initials: 'Rx',
  address: '',
}
