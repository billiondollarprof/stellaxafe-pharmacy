/*
 * components/find/SpeakWindow.tsx: say the medicine's name, then tap the
 * right one of the 1, 2 or 3 nearest.
 *
 * Why: request 305. A phone can hear a medicine's name wrongly, so what it
 * heard is shown and the person picks.
 *
 * The phone's own keyboard hears better than a web page can, on an iPhone most
 * of all (request 386). So the window always has a box: tap it, then the
 * microphone on the keyboard. The nearest medicines show as the words come.
 *
 * Never: go on without the person's tap.
 */
'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './find.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import Icon from '@/components/shell/Icon'
import { nearest, searchWords, type Sayable } from '@/lib/find/heard'
import { listen, type SpeechProblem } from '@/lib/find/speech'

const WORDS: Record<SpeechProblem, string> = {
  'not allowed':
    'The microphone is not allowed. Allow it for this app in the settings of your phone or browser, then try again.',
  none: 'This device cannot listen by itself. Use the microphone on your keyboard.',
  'nothing heard': 'Nothing was heard. Say the name again, close to the phone.',
  'no internet': 'Speaking needs the internet. Check it and try again, or type the name.',
  failed: 'It could not listen. Try again, or type the name.',
}

export default function SpeakWindow<T extends Sayable>({
  lines,
  onPick,
  onSearch,
  onClose,
}: {
  lines: T[]
  onPick: (line: T) => void
  // Not one of them: put the words in the search box instead.
  onSearch: (words: string) => void
  onClose: () => void
}) {
  const [turn, setTurn] = useState(1)
  const [words, setWords] = useState('')
  const [heard, setHeard] = useState<string[] | null>(null)
  const [problem, setProblem] = useState<SpeechProblem | null>(null)
  // The list may be read again while it listens. The latest one is used.
  const latest = useRef(lines)
  useEffect(() => {
    latest.current = lines
  })
  const [found, setFound] = useState<T[]>([])
  // What is in the box, once the person taps it. Null: it was never tapped.
  const [typed, setTyped] = useState<string | null>(null)
  const stop = useRef<() => void>(() => undefined)

  // ===== 1. Listen, once for each turn =====
  useEffect(() => {
    stop.current = listen(
      setWords,
      (guesses) => {
        setFound(nearest(latest.current, guesses))
        setHeard(guesses)
      },
      setProblem,
    )
    return () => stop.current()
  }, [turn])
  function again() {
    setTyped(null)
    setFound([])
    setWords('')
    setHeard(null)
    setProblem(null)
    setTurn(turn + 1)
  }

  // The keyboard and the page cannot both use the microphone.
  function keyboardInstead() {
    if (typed !== null) return
    stop.current()
    setTyped('')
    setFound([])
    setHeard(null)
    setProblem(null)
  }
  function type(text: string) {
    setTyped(text)
    setFound(nearest(latest.current, [text]))
  }

  // ===== 2. The window =====
  const typing = typed !== null
  const listening = !typing && !heard && !problem
  const said = typing ? typed.trim() : (heard?.[0] ?? '')
  return (
    <FloatingWindow
      title={
        listening || (typing && !said)
          ? 'Say the name'
          : problem
            ? 'Speak'
            : found.length
              ? 'Which one?'
              : 'Not found'
      }
      why={
        problem
          ? WORDS[problem]
          : typing
            ? 'Tap the microphone on your keyboard, then say the name.'
            : heard
              ? `Heard: “${heard[0]}”`
              : 'For example: “Amoxicillin 500”.'
      }
      onClose={onClose}
    >
      {listening ? (
        <div className={styles.listening} role="status">
          <span className={styles.mic}>
            <Icon name="mic" size={30} />
          </span>
          <b>{words || 'Listening…'}</b>
        </div>
      ) : null}
      <label className={styles.byKeyboard} data-keyboard={typing}>
        {typing ? null : <span>Or tap here, then the microphone on your keyboard</span>}
        <input
          type="text"
          className={windowStyles.input}
          aria-label="Say or type the name"
          placeholder="Name of the medicine"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={typed ?? ''}
          onFocus={keyboardInstead}
          onChange={(event) => type(event.target.value)}
        />
      </label>
      {said && found.length > 0 ? (
        <div className={styles.found}>
          {found.map((line) => (
            <button key={line.id} type="button" onClick={() => onPick(line)}>
              <b>{line.name}</b>
              {line.strength ? <small>{line.strength}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className={windowStyles.buttons}>
        {said ? (
          <button
            type="button"
            className={windowStyles.button}
            onClick={() => onSearch(searchWords(said))}
          >
            Search for it
          </button>
        ) : (
          <button type="button" className={windowStyles.button} onClick={onClose}>
            Cancel
          </button>
        )}
        {listening || problem === 'none' ? null : (
          <button
            type="button"
            className={`${windowStyles.button} ${windowStyles.primary}`}
            onClick={again}
          >
            Say it again
          </button>
        )}
      </div>
    </FloatingWindow>
  )
}
