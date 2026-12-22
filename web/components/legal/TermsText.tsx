/*
 * components/legal/TermsText.tsx: the words of the Terms of Use, for staff.
 *
 * Why: the Rhema app's terms (its request 156: staff "agreeing to protect
 * ... information, you know, all those standard practice"), rewritten for
 * a pharmacy. Every invited member of staff agrees to these the first time
 * they sign in.
 *
 * Never: promise something the app does not do. Keep it in step with
 * PrivacyText.tsx.
 */
import Link from 'next/link'

export default function TermsText() {
  return (
    <>
      <h2>1. Agreeing to these terms</h2>
      <p>
        These terms are for every member of staff who uses StellaXafe Pharmacy. You agree to them
        the first time you sign in. If you do not agree, do not use the app, and tell the admin of
        your pharmacy.
      </p>
      <p>
        The account belongs to your pharmacy. StellaXafe Technologies Limited built the app and
        looks after it for the pharmacy.
      </p>

      <h2>2. Your account is yours alone</h2>
      <ul>
        <li>Only staff the pharmacy has invited may use the app.</li>
        <li>Never share your PIN or your email code, and never let anybody work in your name.</li>
        <li>Lock the screen when you step away. Sign out at the end of your shift.</li>
      </ul>

      <h2>3. The pharmacy&apos;s information is confidential</h2>
      <ul>
        <li>Use the app only for your work at the pharmacy.</li>
        <li>
          Never copy, photograph or send the pharmacy&apos;s stock, prices or sales outside the app
          unless the admin allows it.
        </li>
        <li>This duty continues after you leave the pharmacy.</li>
      </ul>

      <h2>4. Everything is recorded</h2>
      <p>
        The app records who added or changed what, and when. The admin may look at this record at
        any time.
      </p>

      <h2>5. Mistakes and problems</h2>
      <p>
        If you make a mistake, correct it in the app and tell the admin. If you think somebody has
        seen what they should not, tell the admin the same day.
      </p>

      <h2>6. When the network is down</h2>
      <p>
        Keep working. What you save waits on your device and goes to the server when the network is
        back. A small note on the screen says how many entries are waiting.
      </p>

      <h2>7. Breaking these terms</h2>
      <p>
        Breaking these terms can lead to your account being switched off by the admin. How your
        information is handled is in the <Link href="/privacy/">Privacy Policy</Link>.
      </p>
    </>
  )
}
