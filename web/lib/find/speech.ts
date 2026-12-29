/*
 * lib/find/speech.ts: the phone's own listening, for one medicine name.
 *
 * Why: request 305 ("speak"), and docs/PLAN.md part 6: the phone or browser's
 * own speech recognition, which is free. The phone's maker (Google or Apple)
 * turns the voice into words. The app keeps no recording.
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
  onend: (() => void) | null
  start: () => void
  abort: () => void
}
type Maker = new () => Listener

function maker(): Maker | undefined {
  const known = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }
  return known.SpeechRecognition ?? known.webkitSpeechRecognition
}

const PROBLEMS: Record<string, SpeechProblem> = {
  'not-allowed': 'not allowed',
  'service-not-allowed': 'none',
  'audio-capture': 'none',
  'no-speech': 'nothing heard',
  network: 'no internet',
}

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
  const finish = (tell: () => void) => {
    if (over) return
    over = true
    tell()
  }

  function start(lang: string) {
    if (!Make) return finish(() => onProblem('none'))
    let again = false
    listener = new Make()
    listener.lang = lang
    listener.interimResults = true
    listener.maxAlternatives = 5
    listener.onresult = (event) => {
      if (over) return
      const latest = event.results[event.results.length - 1]
      const guesses = Array.from({ length: latest.length }, (_, index) => latest[index].transcript)
      if (latest.isFinal) finish(() => onHeard(guesses))
      else onWords(guesses[0] ?? '')
    }
    listener.onerror = ({ error }) => {
      // Not every phone knows Nigerian English. British English is next.
      if (error === 'language-not-supported' && lang !== 'en-GB') again = true
      else if (error !== 'aborted') finish(() => onProblem(PROBLEMS[error] ?? 'failed'))
    }
    listener.onend = () => {
      if (again && !over) start('en-GB')
      else finish(() => onProblem('nothing heard'))
    }
    try {
      listener.start()
    } catch {
      finish(() => onProblem('failed'))
    }
  }
  start('en-NG')
  return () => {
    over = true
    listener?.abort()
  }
}
