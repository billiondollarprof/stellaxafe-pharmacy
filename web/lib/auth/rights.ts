/*
 * lib/auth/rights.ts: what the signed in person may do, as the database says.
 *
 * Why: request 387 (Anthony, 2026-12-30): a pharmacist restocks only when the
 * place has no store owner, or with admin access. A role alone no longer
 * answers it, so the database is asked (my_rights) and the screens follow.
 *
 * Never: work a right out from the role here. Never treat it as the lock: the
 * database refuses the wrong person whatever a screen shows.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isNetworkFailure } from '../offline/outbox'

export type Rights = {
  sell: boolean
  // Receive stock, correct the numbers, and enter prices.
  restock: boolean
  change_own_role: boolean
  make_owner: boolean
}

export const NO_RIGHTS: Rights = {
  sell: false,
  restock: false,
  change_own_role: false,
  make_owner: false,
}

export async function loadRights(client: SupabaseClient): Promise<Rights | 'offline'> {
  const { data, error } = await client.rpc('my_rights')
  if (error && isNetworkFailure(error)) return 'offline'
  return { ...NO_RIGHTS, ...(data as Partial<Rights> | null) }
}

// A person this device remembered before rights existed has none until the
// database answers.
export const rightsOf = (person: { rights?: Rights } | null | undefined): Rights =>
  person?.rights ?? NO_RIGHTS
