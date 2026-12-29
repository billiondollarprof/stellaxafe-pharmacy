/*
 * lib/find/heard.ts: from what the phone heard to the 1, 2 or 3 medicines the
 * person most likely said.
 *
 * Why: request 305: "2 to 3 nearest names, 1 when clear". A phone hears
 * "a moxie cillin 500 milligrams", so the spaces are taken out, the words
 * that are not the name are dropped, and the strength said is used to choose
 * between strengths.
 *
 * Never: pick for the person. They always tap the right one.
 */

export type Sayable = {
  id: number
  name: string
  strength: string | null
  ingredient?: string | null
}

// ===== 1. How far apart two words are =====
// How many single letter changes turn one word into the other.
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1))
      diagonal = above
    }
  }
  return row[b.length]
}

// ===== 2. The name and the strength in what was said =====
const NOT_THE_NAME =
  /\b(milligrams?|milligrammes?|mgs?|grams?|millilitres?|milliliters?|mls?|micrograms?|mcg|percent|tablets?|capsules?|syrups?|suspensions?|injections?|bottles?|packs?|please)\b/g

const lettersOf = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '')

export function takeApart(said: string): { name: string; numbers: string[] } {
  const lower = said.toLowerCase().replace(/(\d)([a-z])/g, '$1 $2')
  return {
    name: lettersOf(lower.replace(NOT_THE_NAME, ' ')),
    numbers: lower.match(/\d+(?:\.\d+)?/g) ?? [],
  }
}

// The words to put in the search box: the name as it was said.
export function searchWords(said: string): string {
  const name = said.toLowerCase().replace(/\d+(\.\d+)?/g, ' ')
  return name.replace(NOT_THE_NAME, ' ').replace(/\s+/g, ' ').trim() || said.trim()
}

// ===== 3. The nearest =====
// 0 is the very same. Above this, it is some other word.
const TOO_FAR = 0.4

function howFar(said: string, name: string): number {
  const whole = lettersOf(name)
  if (!whole) return 1
  // Also the start of the name, so "amoxicillin" finds "Amoxicillin and
  // clavulanic acid". A little behind the one with nothing more to its name.
  const start =
    said.length >= 4 && whole.length > said.length
      ? distance(said, whole.slice(0, said.length)) / said.length + 0.05
      : 1
  return Math.min(distance(said, whole) / Math.max(said.length, whole.length), start)
}

// `heard`: what the phone thinks was said, its best guess first.
export function nearest<T extends Sayable>(lines: T[], heard: string[]): T[] {
  const guesses = heard.map(takeApart).filter((guess) => guess.name.length > 1)
  if (guesses.length === 0) return []
  const scored = lines
    .map((line) => {
      const has: string[] = line.strength?.match(/\d+(?:\.\d+)?/g) ?? []
      const scores = guesses.map((guess, index) => {
        const name = howFar(guess.name, line.name)
        // By what is in it too: "paracetamol" finds Panadol, after the names.
        const inside = line.ingredient ? howFar(guess.name, line.ingredient) + 0.15 : 1
        const near = Math.min(name, inside)
        // The strength said settles it between two strengths of one name.
        const strength = guess.numbers.some((number) => has.includes(number)) ? 0 : 0.03
        return { near, score: near + strength + index * 0.02 }
      })
      return { line, ...scores.reduce((best, one) => (one.score < best.score ? one : best)) }
    })
    .filter((one) => one.near <= TOO_FAR)
    .sort((a, b) => a.score - b.score || a.line.name.localeCompare(b.line.name))
  const clear = scored.length > 0 && scored[0].score < 0.03 && !(scored[1]?.score < 0.03)
  return scored.slice(0, clear ? 1 : 3).map((one) => one.line)
}
