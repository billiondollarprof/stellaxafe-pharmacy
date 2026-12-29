/*
 * lib/medicines/counts.ts: how many lines are on the pharmacy's list, for
 * the tiles on Home.
 *
 * Why: the database counts, so Home never downloads the whole list.
 *
 * Never: answer with half the counts. If one fails, the old ones stay.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type MedicineCounts = {
  medicines: number
  supplies: number
  waiting: number
  unchecked: number
}

export async function countMedicines(client: SupabaseClient): Promise<MedicineCounts | null> {
  // Lines on the list now. head: true means "the number only, no rows".
  const active = () =>
    client.from('medicines').select('id', { count: 'exact', head: true }).eq('is_active', true)
  const answers = await Promise.all([
    active().eq('kind', 'medicine'),
    active().eq('kind', 'supply'),
    active().eq('status', 'pending'),
    active().eq('status', 'standard').eq('source', 'starter').is('confirmed_at', null),
  ])
  if (answers.some((answer) => answer.error || answer.count === null)) return null
  const [medicines, supplies, waiting, unchecked] = answers.map((answer) => answer.count as number)
  return { medicines, supplies, waiting, unchecked }
}
