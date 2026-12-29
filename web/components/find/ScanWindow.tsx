/*
 * components/find/ScanWindow.tsx: the camera, looking for a barcode.
 *
 * Why: request 305. It closes by itself the moment the barcode is read, so
 * there is no button to take a picture.
 *
 * Never: leave the camera on after the window closes.
 */
'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './find.module.css'
import FloatingWindow from '@/components/confirm/FloatingWindow'
import windowStyles from '@/components/confirm/FloatingWindow.module.css'
import { startCamera, type CameraProblem } from '@/lib/find/camera'

const WORDS: Record<CameraProblem, string> = {
  'not allowed':
    'The camera is not allowed. Allow it for this app in the settings of your phone or browser, then try again.',
  none: 'No camera was found on this device. Type the name, or the number under the barcode.',
  failed: 'The camera could not start. Check the internet and try again.',
}

export default function ScanWindow({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void
  onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [problem, setProblem] = useState<CameraProblem | null>(null)
  const tell = useRef(onCode)
  useEffect(() => {
    tell.current = onCode
  })

  useEffect(() => {
    if (!video.current) return
    return startCamera(video.current, (code) => tell.current(code), setProblem)
  }, [])

  return (
    <FloatingWindow
      title="Scan the barcode"
      why={problem ? WORDS[problem] : 'Hold the pack still, with the whole barcode in the frame.'}
      onClose={onClose}
    >
      {problem ? null : (
        <div className={styles.camera}>
          <video ref={video} muted playsInline aria-label="What the camera sees" />
          <span className={styles.frame} aria-hidden="true" />
        </div>
      )}
      <div className={windowStyles.buttons}>
        <button type="button" className={windowStyles.button} onClick={onClose}>
          Cancel
        </button>
      </div>
    </FloatingWindow>
  )
}
