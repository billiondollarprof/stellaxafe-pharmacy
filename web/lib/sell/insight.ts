/*
 * lib/sell/insight.ts: the numbers behind the charts on Home, and the words
 * under them.
 *
 * Why: request 388 (Anthony, 2026-12-30): "do the charts, the insight charts."
 * The database adds them up (sales_insight), so a phone never downloads a year
 * of sales.
 *
 * Never: guess a number. When it cannot be read, the last chart stays.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

// ===== 1. The periods, as on Rhema's Home =====
export type Period = 'week' | 'month' | 'year' | 'five_years'
// The key, the button, and the words in the heading.
export const PERIODS: [Period, string, string][] = [
  ['week', 'Week', 'this week'],
  ['month', 'Month', 'in 30 days'],
  ['year', 'Year', 'in 12 months'],
  ['five_years', '5 years', 'in 5 years'],
]

// ===== 2. What the database answers =====
export type Step = { day: string; sales: number; total: number }
export type Best = { name: string; strength: string | null; total: number }
export type Insight = { steps: Step[]; best: Best[] }

export async function loadInsight(client: SupabaseClient, period: Period): Promise<Insight | null> {
  const { data, error } = await client.rpc('sales_insight', { period })
  const answer = data as Insight | null
  return error || !Array.isArray(answer?.steps) || !Array.isArray(answer.best) ? null : answer
}

// ===== 3. A step in words: short under the chart, whole when it is pointed at =====
const SHORT: Record<Period, Intl.DateTimeFormatOptions> = {
  week: { weekday: 'short' },
  month: { day: 'numeric', month: 'short' },
  year: { month: 'short' },
  five_years: { year: 'numeric' },
}
const WHOLE: Record<Period, Intl.DateTimeFormatOptions> = {
  week: { weekday: 'long', day: 'numeric', month: 'long' },
  month: { weekday: 'long', day: 'numeric', month: 'long' },
  year: { month: 'long', year: 'numeric' },
  five_years: { year: 'numeric' },
}
export function stepWords(day: string, period: Period, whole = false): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    ...(whole ? WHOLE : SHORT)[period],
  }).format(new Date(`${day}T00:00:00Z`))
}

// At most `most` of them, spread evenly, always with the last one (today).
export function spread<T>(all: T[], most: number): T[] {
  if (all.length <= most) return all
  const gap = Math.ceil((all.length - 1) / (most - 1))
  return all.filter((_, index) => (all.length - 1 - index) % gap === 0)
}
