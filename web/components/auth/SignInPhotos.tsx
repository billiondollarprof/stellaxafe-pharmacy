/*
 * components/auth/SignInPhotos.tsx: the layer behind the sign in card and
 * the lock screen.
 *
 * Why: copied from the Rhema app (its request 110), where it is a slideshow
 * of the hospital's own photos under a blue wash. Those photos show doctors,
 * nurses and patients, so they do not belong in a pharmacy. Until the
 * pharmacy has photos of its own, this layer is the blue wash alone.
 *
 * Never: put anything a person must read here. It is decoration, so a screen
 * reader skips it, and the wash keeps the white card easy to read.
 */
import styles from './SignInPhotos.module.css'

// ===== 1. The blue layer =====
export default function SignInPhotos() {
  return (
    <div className={styles.photos} aria-hidden="true">
      <div className={styles.wash} />
    </div>
  )
}
