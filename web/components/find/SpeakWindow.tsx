/*
 * components/find/SpeakWindow.tsx: say the medicine's name, then tap the
 * right one of the 1, 2 or 3 nearest.
 *
 * Why: request 305. A phone can hear a medicine's name wrongly, so what it
 * heard is shown and the person picks.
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
  none: 'This device cannot listen here. Tap the search box, then the microphone on your keyboard.',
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

  // ===== 1. Listen, once for each turn =====
  useEffect(
    () =>
      listen(
        setWords,
        (guesses) => {
          setFound(nearest(latest.current, guesses))
          setHeard(guesses)
        },
        setProblem,
      ),
    [turn],
  )
  function again() {
    setWords('')
    setHeard(null)
    setProblem(null)
    setTurn(turn + 1)
  }

  // ===== 2. The window =====
  const listening = !heard && !problem
  return (
    <FloatingWindow
      title={
        listening ? 'Say the name' : problem ? 'Speak' : found.length ? 'Which one?' : 'Not found'
      }
      why={
        problem
          ? WORDS[problem]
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
      {heard && found.length > 0 ? (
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
        {heard ? (
          <button
            type="button"
            className={windowStyles.button}
            onClick={() => onSearch(searchWords(heard[0]))}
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
