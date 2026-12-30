/*
 * app/sell/_parts/ScreenButton.tsx: the button that connects the customer's
 * screen to this till, and its window.
 *
 * Why: requests 374 and 389: a second screen that shows the customer the sale.
 * On a cable, it is a second window of this app: instant, with no internet and
 * no code. A separate tablet or phone shows 6 letters and numbers, typed here
 * once, and needs the internet.
 *
 * Never: connect a screen without the code on it.
 */
'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import styles from './sell.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import Icon from '@/components/shell/Icon'
import { detectPlatform } from '@/lib/install/device'
import { openBeside, type Opened } from '@/lib/screen/beside'
import { tidyScreenCode } from '@/lib/screen/key'
import {
  connectScreen,
  disconnectScreen,
  loadScreens,
  setTill,
  useTill,
  type Screen,
} from '@/lib/screen/till'

export default function ScreenButton({
  client,
  placeId,
}: {
  client: SupabaseClient
  placeId: number
}) {
  const screen = useTill(placeId)
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [others, setOthers] = useState<Screen[]>([])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [way, setWay] = useState<'choose' | 'beside' | 'code'>('choose')
  const [opened, setOpened] = useState<Opened | null>(null)

  // ===== 1. The screens this place has already =====
  useEffect(() => {
    if (!open || screen) return
    let current = true
    void loadScreens(client).then((all) => current && setOthers(all))
    return () => {
      current = false
    }
  }, [client, open, screen])

  function start() {
    setCode('')
    setProblem(null)
    setOpened(null)
    // A phone or a tablet has no second screen on a cable.
    const small = ['iphone', 'ipad', 'android'].includes(detectPlatform())
    setWay(small ? 'code' : 'choose')
    setOpen(true)
  }

  // ===== 2. Connect, and disconnect =====
  async function connect() {
    setBusy(true)
    setProblem(null)
    const answer = await connectScreen(client, code)
    setBusy(false)
    if ('problem' in answer) setProblem(answer.problem)
    else setTill(placeId, answer)
  }
  async function beside() {
    setWay('beside')
    setOpened(await openBeside())
  }
  async function disconnect() {
    if (!screen) return
    setBusy(true)
    setProblem(null)
    const done = await disconnectScreen(client, screen)
    setBusy(false)
    if (!done) return setProblem('It did not disconnect. Check the internet and try again.')
    setTill(placeId, null)
    setOpen(false)
  }

  // ===== 3. The button and its window =====
  const address = typeof location === 'undefined' ? '' : `${location.host}/screen`
  return (
    <>
      <button type="button" className={styles.screenButton} onClick={start}>
        <Icon name="screen" size={18} />
        {screen ? `Screen ${screen.number}` : 'Customer’s screen'}
      </button>
      {open && screen ? (
        <FloatingWindow
          title={`Screen ${screen.number} is connected`}
          why="It shows each sale you type here, and clears after payment. If you disconnect it, it shows a new code to connect again."
          onClose={() => setOpen(false)}
        >
          {problem ? (
            <p className={`${windowStyles.problem} ${styles.screenProblem}`}>{problem}</p>
          ) : null}
          <div className={windowStyles.buttons}>
            <button
              type="button"
              className={windowStyles.button}
              disabled={busy}
              onClick={() => void disconnect()}
            >
              {busy ? 'Disconnecting…' : 'Disconnect'}
            </button>
            <button
              type="button"
              className={`${windowStyles.button} ${windowStyles.primary}`}
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
        </FloatingWindow>
      ) : null}
      {open && !screen && way === 'choose' ? (
        <FloatingWindow title="Where is the customer’s screen?" onClose={() => setOpen(false)}>
          <div className={styles.ways}>
            <button type="button" className={styles.way} onClick={() => void beside()}>
              <b>On this computer</b>
              <small>A second screen joined with a cable. Works with no internet.</small>
            </button>
            <button type="button" className={styles.way} onClick={() => setWay('code')}>
              <b>A separate tablet or phone</b>
              <small>It shows a code to type here. Needs internet.</small>
            </button>
          </div>
        </FloatingWindow>
      ) : null}
      {open && !screen && way === 'beside' && opened ? (
        <FloatingWindow
          title={opened === 'blocked' ? 'The browser stopped it' : 'The customer’s screen is open'}
          onClose={() => setOpen(false)}
        >
          {opened === 'blocked' ? (
            <p>Allow pop-ups for this site in the browser, then try again.</p>
          ) : (
            <ol className={styles.steps}>
              {opened === 'drag' ? <li>Drag the new window to the customer’s screen.</li> : null}
              <li>Click once inside it, so it fills the screen.</li>
            </ol>
          )}
          <div className={windowStyles.buttons}>
            {opened === 'blocked' ? (
              <button type="button" className={windowStyles.button} onClick={() => void beside()}>
                Try again
              </button>
            ) : null}
            <button
              type="button"
              className={`${windowStyles.button} ${windowStyles.primary}`}
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
        </FloatingWindow>
      ) : null}
      {open && !screen && way === 'code' ? (
        <FloatingWindow title="Connect the customer’s screen" onClose={() => setOpen(false)}>
          <ol className={styles.steps}>
            <li>
              On the other tablet, phone or TV, open <b>{address}</b>
            </li>
            <li>Type the 6 letters and numbers it shows.</li>
          </ol>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (code.length === 6 && !busy) void connect()
            }}
          >
            <label className={styles.codeLabel} htmlFor="screen-code">
              Code on the screen
            </label>
            <input
              id="screen-code"
              className={`${windowStyles.input} ${styles.code}`}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              onChange={(event) => {
                setCode(tidyScreenCode(event.target.value))
                setProblem(null)
              }}
            />
            {problem ? (
              <p className={`${windowStyles.problem} ${styles.screenProblem}`}>{problem}</p>
            ) : null}
            {others.length ? (
              <div className={styles.others}>
                <span className={styles.muted}>Or use one you have already:</span>
                {others.map((one) => (
                  <button
                    key={one.id}
                    type="button"
                    className={windowStyles.button}
                    onClick={() => setTill(placeId, one)}
                  >
                    Screen {one.number}
                  </button>
                ))}
              </div>
            ) : null}
            <div className={windowStyles.buttons}>
              <button type="button" className={windowStyles.button} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className={`${windowStyles.button} ${windowStyles.primary}`}
                disabled={code.length !== 6 || busy}
              >
                {busy ? 'Connecting…' : 'Connect'}
              </button>
            </div>
          </form>
        </FloatingWindow>
      ) : null}
    </>
  )
}
