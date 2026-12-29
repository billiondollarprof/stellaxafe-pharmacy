/*
 * lib/admin/place.ts: the place's own details: its name, address and phone.
 *
 * Why: receipts print them (request 357, 2026-12-29), so the admin can fill
 * them in or put them right after the setup.
 *
 * Never: decide here who may change them. The database lets only the admin
 * of that place do it.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isNetworkFailure } from '../offline/outbox'
import type { Address } from '../setup/setup'

export type PlaceDetails = { id: number; name: string; phone: string } & Address

export async function readPlace(client: SupabaseClient): Promise<PlaceDetails | null> {
  // The database shows a person their own place only.
  const { data } = await client
    .from('places')
    .select('id, name, country, state, area, address, phone')
    .maybeSingle()
  if (!data) return null
  return {
    id: data.id,
    name: data.name,
    country: data.country,
    state: data.state ?? '',
    area: data.area ?? '',
    address: data.address ?? '',
    phone: data.phone ?? '',
  }
}

// Null when it was saved, or the words to show.
export async function savePlace(
  client: SupabaseClient,
  { id, ...details }: PlaceDetails,
): Promise<string | null> {
  const { data, error } = await client
    .from('places')
    .update({ ...details, name: details.name.trim(), address: details.address.trim() })
    .eq('id', id)
    .select('id')
  if (error && isNetworkFailure(error)) return 'No network. Check the connection and try again.'
  // No row back means nothing was saved.
  if (error || !data?.length) return 'That was not saved. Try again.'
  return null
}
