/*
 * lib/brand/brand.ts: the app's name, in one place.
 *
 * Why: every screen takes the name from here, so it is changed once. The
 * app is amaraMED (Anthony, 2026-12-22: "small letter A, M, A, R, A. Then
 * med should be all caps"). Until then it was StellaXafe Pharmacy. Each
 * place's own name comes from the database, not from here.
 *
 * Never: put a place's or a customer's details in here.
 */

// ===== 1. The shape =====
export type Brand = {
  key: string
  // "amaraMED": the tab, the app name, the alt text.
  name: string
  // "amaraMED": the installed app's short name and the install words.
  short: string
  // An address line for printouts; empty leaves it out.
  address: string
}

// ===== 2. The one in use =====
export const BRAND: Brand = {
  key: 'pharmacy',
  name: 'amaraMED',
  short: 'amaraMED',
  address: '',
}
