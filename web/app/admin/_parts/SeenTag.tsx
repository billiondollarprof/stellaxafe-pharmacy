/*
 * app/admin/_parts/SeenTag.tsx: the small tag beside a staff member:
 * Online, or how long ago they were last seen.
 *
 * Why: Anthony, 2026-12-08 (requests 299 and 300): "instead of showing
 * offline, it should show last seen. Last seen 5 minutes ago... use the
 * short form of hours, HRS, and minutes... MINS, and you can make the font
 * smaller and hang it where you could have written offline."
 *
 * Never: show seconds. The shortest is "1 min ago".
 */
import styles from './admin.module.css'
import { agoWords } from '@/lib/admin/admin'

export default function SeenTag({ online, seen }: { online: boolean; seen: string | null }) {
  if (online) return <span className={`${styles.tag} ${styles.tagGreen}`}>Online</span>
  // Only somebody who has never signed in since they were invited (request 302).
  if (!seen) return <span className={`${styles.tag} ${styles.tagGrey}`}>Never signed in</span>
  // "Last seen" over "6 hrs, 20 mins ago", small, so it fits where Offline was.
  return (
    <span className={`${styles.tag} ${styles.tagGrey} ${styles.tagSeen}`}>
      <span>Last seen</span>
      <span>{agoWords(seen)}</span>
    </span>
  )
}
