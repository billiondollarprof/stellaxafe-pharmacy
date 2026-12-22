/*
 * lib/setup/setup.ts: what the setup screen asks for and sends.
 *
 * Why: opening a new place starts with a setup code from StellaXafe
 * (request 357). The code goes to our Worker (/api/setup/open), which hands
 * it to the database. After the email code, the place itself is opened by
 * the database function finish_setup.
 *
 * Never: keep the setup code on the device, or decide here if it is good.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isNetworkFailure } from '../offline/outbox'
import type { Kind } from './kinds'

// ===== 1. The person's open setup, as the database tells it =====
export type OpenSetup = {
  name: string
  // The kind that was paid for, or null when they may choose.
  only_kind: Kind | null
  open_kinds: Kind[]
}

export async function mySetup(client: SupabaseClient): Promise<OpenSetup | null> {
  const { data } = await client.rpc('my_setup')
  return data && typeof data === 'object' && 'name' in data ? (data as OpenSetup) : null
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
export async function handInCode(
  code: string,
  name: string,
  email: string,
): Promise<string | null> {
  let answer = 'failed'
  try {
    const response = await fetch('/api/setup/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name, email }),
    })
    answer = ((await response.json()) as { answer?: string }).answer ?? 'failed'
  } catch {
    // No network, or no Worker: the words below.
  }
  if (answer === 'ok') return null
  if (answer === 'no_code') {
    return 'That setup code does not work. Check it, or ask StellaXafe for a new one.'
  }
  if (answer === 'wait') return 'Too many wrong codes. Wait an hour, then try again.'
  if (answer === 'has_place') return 'This email already belongs to a place. Use a different email.'
  return 'That did not work. Check the internet and try again.'
}

// ===== 4. Opening the place. Null when it worked, or the words to show =====
export type NewPlace = { kind: Kind; name: string; state: string; phone: string }

export async function openPlace(client: SupabaseClient, place: NewPlace): Promise<string | null> {
  const { data, error } = await client.rpc('finish_setup', {
    place_name: place.name.trim(),
    place: place.kind,
    place_state: place.state || null,
    place_phone: place.phone || null,
  })
  if (error && isNetworkFailure(error)) return 'No network. Check the connection and try again.'
  if (data === 'done') return null
  if (data === 'not_open') return 'The setup code has run out. Ask StellaXafe for a new one.'
  return 'That did not work. Try again, or ask StellaXafe.'
}

// ===== 5. Who is in the middle of a setup on this device =====
// Only their id, so a refresh carries on. Never the code.
const HALF_KEY = 'pharmacy-setting-up'

export function rememberSetup(id: string | null) {
  try {
    if (id) localStorage.setItem(HALF_KEY, id)
    else localStorage.removeItem(HALF_KEY)
  } catch {
    // Storage blocked: a refresh starts from the code again, nothing is lost.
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
