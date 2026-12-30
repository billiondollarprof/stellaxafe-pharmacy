/*
 * lib/setup/setup.ts: what the setup screen asks for and sends.
 *
 * Why: opening a new place starts with a setup code from StellaXafe
 * (request 357). First the code alone, then the email with it. Both go to our
 * Worker (/api/setup/code and /api/setup/open), which hands them to the database. After the email code, the place itself is opened by
 * the database function finish_setup.
 *
 * Never: keep the setup code on the device, or decide here if it is good.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isNetworkFailure } from '../offline/outbox'
import type { Kind } from './kinds'

// ===== 1. The person's open setup, as the database tells it =====
export type OpenSetup = {
  // The kind that was paid for, or null when they may choose.
  only_kind: Kind | null
  open_kinds: Kind[]
}

export async function mySetup(client: SupabaseClient): Promise<OpenSetup | null> {
  const { data } = await client.rpc('my_setup')
  return data && typeof data === 'object' && 'open_kinds' in data ? (data as OpenSetup) : null
}

// ===== 2. The code, typed with or without its lines =====
// "sxab12cd34" and "SX AB12 CD34" both become SX-AB12-CD34.
export function tidyCode(typed: string): string {
  const plain = typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const body = (plain.startsWith('SX') ? plain.slice(2) : plain).slice(0, 8)
  if (!plain.startsWith('SX')) return plain.length < 2 ? plain : `SX-${groups(body)}`
  return body ? `SX-${groups(body)}` : 'SX'
}

function groups(body: string): string {
  return body.length > 4 ? `${body.slice(0, 4)}-${body.slice(4)}` : body
}

export function codeLooksWhole(code: string): boolean {
  return /^SX-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)
}

// ===== 3. Handing in the code. Null when it worked, or the words to show =====
type Answer = { answer?: string; tries_left?: number; minutes?: number }

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function answerWords({ answer, tries_left, minutes }: Answer): string | null {
  if (answer === 'ok') return null
  if (answer === 'no_code') {
    const left = tries_left
      ? ` You have ${tries_left} more ${tries_left === 1 ? 'try' : 'tries'}.`
      : ''
    return `This setup code does not work.${left}`
  }
  if (answer === 'wait') {
    return `Too many wrong codes. Wait ${count(minutes || 30, 'minute')}, then try again.`
  }
  if (answer === 'has_place') return 'This email already belongs to a place. Use a different email.'
  if (answer === 'has_setup') {
    return 'This email has a setup to finish first. Go to sign in and use this email.'
  }
  return 'That did not work. Check the internet and try again.'
}

async function ask(route: 'code' | 'open', body: Record<string, string>): Promise<string | null> {
  try {
    const response = await fetch(`/api/setup/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return answerWords((await response.json()) as Answer)
  } catch {
    // No network, or no Worker.
    return answerWords({})
  }
}

// The first screen: is this code good?
export const checkCode = (code: string) => ask('code', { code })

// The second screen: the same code with the person's email.
export const handInCode = (code: string, email: string) => ask('open', { code, email })

// ===== 4. Opening the place. Null when it worked, or the words to show =====
// The address, as receipts print it. The area is the local government.
export type Address = { country: string; state: string; area: string; address: string }
export const NO_ADDRESS: Address = { country: 'Nigeria', state: '', area: '', address: '' }

export const addressWhole = (one: Address) =>
  Boolean(one.country && one.state && one.area && one.address.trim().length >= 5)

// The digits of a Nigerian phone number, 0 first, or null when it is not one.
export function phoneDigits(typed: string): string | null {
  const digits = typed.replace(/\D/g, '').replace(/^234/, '0')
  return /^0\d{10}$/.test(digits) ? digits : null
}
export const PHONE_WRONG = 'A phone number has 11 digits and starts with 0.'

// What the person opening it is there (request 387). They have admin access
// whichever they pick.
export const openersFor = (kind: Kind | null): [string, string, string][] => [
  ['owner', 'Store owner', 'It is my place. I sell, receive stock and add people'],
  ['pharmacist', 'Pharmacist', 'I run it as the pharmacist, and do the same'],
  [
    'admin',
    kind === 'hospital' ? 'Admin of the hospital' : 'Admin of the pharmacy',
    'I set it up for somebody else. I do not sell',
  ],
]

export type NewPlace = {
  person: string
  role: string
  kind: Kind
  name: string
  phone: string
} & Address

export async function openPlace(client: SupabaseClient, place: NewPlace): Promise<string | null> {
  const { data, error } = await client.rpc('finish_setup', {
    person_name: place.person.trim(),
    place_name: place.name.trim(),
    place: place.kind,
    place_state: place.state || null,
    place_phone: place.phone || null,
    place_country: place.country,
    place_area: place.area || null,
    place_address: place.address.trim() || null,
  })
  if (error && isNetworkFailure(error)) return 'No network. Check the connection and try again.'
  if (data === 'done') {
    await sayWhatIAm(client, place.role)
    return null
  }
  if (data === 'not_open') return 'This setup is closed. Ask StellaXafe for a new code.'
  return 'That did not work. Try again, or ask StellaXafe.'
}

// The place opens with an admin. Alone in it, they may say what they are. If the
// network drops here the place is still open, and they pick it again in Admin.
async function sayWhatIAm(client: SupabaseClient, role: string) {
  if (role === 'admin') return
  const { data } = await client.auth.getSession()
  const id = data.session?.user.id
  if (!id) return
  const change = () => client.from('staff').update({ role, can_admin: true }).eq('id', id)
  const { error } = await change()
  if (error) await change()
}

// ===== 5. Who is in the middle of a setup on this device =====
// Only their id, so a refresh carries on. Never the code.
const HALF_KEY = 'pharmacy-setting-up'

export function rememberSetup(id: string | null) {
  try {
    if (id) localStorage.setItem(HALF_KEY, id)
    else localStorage.removeItem(HALF_KEY)
  } catch {
    // Storage blocked: after a refresh they sign in again, nothing is lost.
  }
}

export function rememberedSetup(): string | null {
  try {
    return localStorage.getItem(HALF_KEY)
  } catch {
    return null
  }
}

// ===== 6. The states of Nigeria, to pick from =====
export const STATES = [
  'Abia',
  'Abuja (FCT)',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
]
