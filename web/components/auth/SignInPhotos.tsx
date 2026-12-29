/*
 * components/auth/SignInPhotos.tsx: the photos behind the sign in card and
 * the lock screen.
 *
 * Why: Anthony, 2026-12-29 (request 357): amaraMED's own pictures behind the
 * sign in page, "floating... zooming in and out" as in the Rhema app, and
 * different from Rhema's. He made them himself, as two collages: 4 tall ones
 * for phones and 4 wide ones for computers, cut into web/public/signin/. The
 * people in them are made up. The slideshow is Rhema's.
 *
 * How it works:
 *   1. Four photos take turns, 7 seconds each. The one on show zooms and
 *      drifts slowly the whole time, then fades slowly into the next.
 *   2. A tall screen (a phone) gets the tall photos, a wide screen gets the
 *      wide ones. The browser picks, so only one set is downloaded.
 *   3. Only the first photo, and the one after it, load at the start. Each
 *      next photo loads while the one before it is on show.
 *   4. Somebody whose device asks for less motion sees the first photo,
 *      still, with no sliding.
 *
 * Never: put anything a person must read on the photos. They are
 * decoration, so a screen reader skips them, and the blue wash keeps the
 * white card easy to read.
 */
'use client'

import { useEffect, useState } from 'react'
import styles from './SignInPhotos.module.css'

// ===== 1. The photos and the timing =====
const PHOTO_COUNT = 4
// 7 seconds each; the fade between two photos takes 2.5 of those (CSS).
const SHOW_EACH_MS = 7000

// ===== 2. The slideshow =====
export default function SignInPhotos() {
  // current: the photo on show. previous: the one fading out behind it.
  // furthest: how far the slideshow has got, so photos load one ahead and
  // stay loaded after.
  const [slides, setSlides] = useState({ current: 0, previous: -1, furthest: 0 })

  useEffect(() => {
    // Less motion asked for: stay on the first photo.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => {
      setSlides((now) => {
        const next = (now.current + 1) % PHOTO_COUNT
        return { current: next, previous: now.current, furthest: Math.max(now.furthest, next) }
      })
    }, SHOW_EACH_MS)
    return () => clearInterval(timer)
  }, [])

  const photos = Array.from({ length: PHOTO_COUNT }, (_, index) => index)

  return (
    <div className={styles.photos} aria-hidden="true">
      {photos.map((index) => {
        // Not reached yet, and not the next one: leave it unloaded for now.
        if (index > slides.furthest + 1) return null
        const state =
          index === slides.current
            ? styles.showing
            : index === slides.previous
              ? styles.leaving
              : ''
        return (
          <picture key={index} className={`${styles.photo} ${styles[`move${index + 1}`]} ${state}`}>
            <source media="(orientation: landscape)" srcSet={`/signin/desktop-${index + 1}.webp`} />
            <img
              src={`/signin/phone-${index + 1}.webp`}
              alt=""
              decoding="async"
              fetchPriority={index === 0 ? 'high' : 'low'}
            />
          </picture>
        )
      })}
      <div className={styles.wash} />
    </div>
  )
}
