/*
 * lib/screen/showing.ts: what goes from the till to the customer's screen, and
 * the short signal that says "look again".
 *
 * Why: request 374: the customer sees the sale while it is typed. The sale
 * itself goes through the database. The signal carries nothing, the same as
 * every other signal in the app (lib/live/changes.ts).
 *
 * Never: send who is selling, the stock left or an expiry date to the screen.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

// ===== 1. What it shows. Null: the welcome =====
export type Showing = {
  state: 'selling' | 'paid'
  lines: { key: number; name: string; what: string; amount: number }[]
  total: number
}
export type Seen = { number: number; place: string | null; showing: Showing | null }

// ===== 2. The signal: one channel for each screen =====
const EVENT = 'look'
export const channelOf = (code: string) => `customer-screen-${code}`

export function listen(client: SupabaseClient, code: string, run: () => void): () => void {
  const channel = client
    .channel(channelOf(code), { config: { broadcast: { self: false } } })
    .on('broadcast', { event: EVENT }, run)
    .subscribe()
  return () => void client.removeChannel(channel)
}
// Opens the way to one screen. Answers what sends the signal, and what closes it.
export function signaller(client: SupabaseClient, code: string) {
  const channel = client.channel(channelOf(code), { config: { broadcast: { self: false } } })
  channel.subscribe()
  return {
    send: () =>
      void channel
        .send({ type: 'broadcast', event: EVENT, payload: {} })
        // A missed signal costs a few seconds: the screen looks by itself too.
        .catch(() => undefined),
    close: () => void client.removeChannel(channel),
  }
}

// ===== 3. The screen's own question =====
// `failed`: no answer, so nothing is known. Null: nobody has connected it.
export async function lookAtScreen(
  client: SupabaseClient,
  key: string,
): Promise<Seen | null | 'failed'> {
  try {
    const { data, error } = await client.rpc('look_at_screen', { screen_key: key })
    if (error) return 'failed'
    return data && typeof data === 'object' && 'number' in data ? (data as Seen) : null
  } catch {
    return 'failed'
  }
}
