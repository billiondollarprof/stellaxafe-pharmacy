/*
 * lib/find/speech.ts: the phone's own listening, for one medicine name.
 *
 * Why: request 305 ("speak"), and docs/PLAN.md part 6: the phone or browser's
 * own speech recognition, which is free. The phone's maker (Google or Apple)
 * turns the voice into words. The app keeps no recording.
 *
 * An iPhone is different (request 386, Anthony, 2026-12-30: "it barely
 * listens... it was just showing listening"). It does not know Nigerian
 * English, it may never say that a sentence is finished, and it stays silent
 * when it is started again too quickly. So: British English straight away on an
 * Apple device, a short silence after the words means finished, a time limit
 * when nothing is heard, and a short rest between two turns.
 *
 * Never: use it for a patient's name or anything about a patient. The voice
 * leaves the phone.
 */
export type SpeechProblem = 'not allowed' | 'none' | 'nothing heard' | 'no internet' | 'failed'

// TypeScript does not know these yet, so only what is used is written here.
type Heard = { isFinal: boolean; length: number; [index: number]: { transcript: string } }
type Listener = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: { results: { length: number; [index: number]: Heard } }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onstart: (() => void) | null
  onend: (() => void) | null
  start: () => void
  abort: () => void
}
type Maker = new () => Listener

function maker(): Maker | undefined {
  const known = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }
  return known.SpeechRecognition ?? known.webkitSpeechRecognition
}

// ===== 1. The times, in milliseconds =====
// This long with no new word: the person has finished.
const QUIET = 1400
// This long with nothing heard at all: say so, never "Listening" for ever.
const NOTHING = 8000
// The first time, the phone asks the person to allow the microphone.
const TO_ALLOW = 30000
// The rest an iPhone needs between two turns.
const REST = 500
let lastStopped = 0

function isApple(): boolean {
  // An iPad says it is a Mac, but a Mac has no touch screen.
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
}

const PROBLEMS: Record<string, SpeechProblem> = {
  'not-allowed': 'not allowed',
  'service-not-allowed': 'none',
  'audio-capture': 'none',
  'no-speech': 'nothing heard',
  network: 'no internet',
}

// ===== 2. Listening =====
// Listens once. onWords shows the words as they come; onHeard gets the final
// guesses, the best first. Answers the way to stop it.
export function listen(
  onWords: (words: string) => void,
  onHeard: (guesses: string[]) => void,
  onProblem: (problem: SpeechProblem) => void,
): () => void {
  const Make = maker()
  let over = false
  let listener: Listener | null = null
  let timer = 0
  const stop = () => {
    over = true
    window.clearTimeout(timer)
    if (listener) lastStopped = Date.now()
    listener?.abort()
  }
  const finish = (tell: () => void) => {
    if (over) return
    stop()
    tell()
  }
  const nothingHeard = () => finish(() => onProblem('nothing heard'))

  function start(lang: string) {
    if (!Make) return finish(() => onProblem('none'))
    let again = false
    let words: string[] = []
    listener = new Make()
    listener.lang = lang
    listener.interimResults = true
    listener.maxAlternatives = 5
    listener.onstart = () => {
      window.clearTimeout(timer)
      if (!over) timer = window.setTimeout(nothingHeard, NOTHING)
    }
    listener.onresult = (event) => {
      if (over) return
      const latest = event.results[event.results.length - 1]
      const guesses = Array.from({ length: latest.length }, (_, index) => latest[index].transcript)
      if (!guesses[0]?.trim()) return
      if (latest.isFinal) finish(() => onHeard(guesses))
      else {
        words = guesses
        onWords(guesses[0])
        window.clearTimeout(timer)
        timer = window.setTimeout(() => finish(() => onHeard(guesses)), QUIET)
      }
    }
    listener.onerror = ({ error }) => {
      // Not every phone knows Nigerian English. British English is next.
      if (error === 'language-not-supported' && lang !== 'en-GB') again = true
      else if (error !== 'aborted') finish(() => onProblem(PROBLEMS[error] ?? 'failed'))
    }
    listener.onend = () => {
      if (over) return
      if (again) start('en-GB')
      // It stopped by itself with words already heard: use them.
      else if (words.length) finish(() => onHeard(words))
      else nothingHeard()
    }
    try {
      window.clearTimeout(timer)
      timer = window.setTimeout(nothingHeard, TO_ALLOW)
      listener.start()
    } catch {
      finish(() => onProblem('failed'))
    }
  }
  const rest = lastStopped + REST - Date.now()
  const begin = () => start(isApple() ? 'en-GB' : 'en-NG')
  if (rest > 0) timer = window.setTimeout(begin, rest)
  else begin()
  return stop
}
