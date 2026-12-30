/*
 * components/legal/PrivacyText.tsx: the words of the Privacy Policy.
 *
 * Why: the Rhema app's policy (its request 156: "a standard privacy
 * protection section... the Nigeria Data Protection Act, everything that I
 * needed"), rewritten for a pharmacy. Same layout: numbered sections, who
 * we are, what is kept, why, who sees it, rights.
 *
 * Every line here must be true of the app as built. When the app changes
 * what it keeps, where, or for how long, this text changes in the same
 * commit, and LEGAL_UPDATED moves. Today the app keeps NO customer details
 * at all: whether a sale may keep a customer's name and phone is waiting
 * for Anthony's decision (docs/PLAN.md, ASK 2). When that is built, section
 * 2 changes and LEGAL_VERSION moves, so staff agree again.
 *
 * Like the Rhema policy (Anthony, 2026-11-08: "Our backend services should
 * be confidential"), the page never names the providers (database, hosting,
 * email) or where they are.
 *
 * Never: promise something the app does not do, or name a person, a key,
 * or a provider.
 */

// The dates shown at the top of both documents.
export const LEGAL_EFFECTIVE = '8 December 2026'
export const LEGAL_UPDATED = '29 December 2026'
// Saved with each staff agreement, so we know which words they agreed to.
export const LEGAL_VERSION = '2026-12-08'

export default function PrivacyText() {
  return (
    <>
      <h2>1. Who we are</h2>
      <p>
        Each pharmacy that uses amaraMED runs its own account, for its own stock, orders and sales.
        Under the Nigeria Data Protection Act 2023 (the Act), each pharmacy is the{' '}
        <b>data controller</b> for its account: it decides what is kept and why, and it answers for
        it.
      </p>
      <p>
        StellaXafe Technologies Limited, registered in Nigeria, built the app and looks after it.
        StellaXafe is a <b>data processor</b>: it works only on each pharmacy&apos;s instructions
        and never uses a pharmacy&apos;s information for anything else.
      </p>
      <p>
        One pharmacy can never see another pharmacy&apos;s information. The database itself checks
        this on every request, not only the screen.
      </p>

      <h2>2. What we keep</h2>
      <ul>
        <li>
          <b>About staff:</b> name, work email, role (store owner, admin, pharmacist, sales or store
          keeper), when they signed in and out, and a scrambled copy of their PIN that nobody can
          read back.
        </li>
        <li>
          <b>About the work:</b> what each person added or changed, and when, in an activity log.
          The log names the record, never a customer.
        </li>
        <li>
          <b>About the pharmacy:</b> its name and the contact details the admin types in.
        </li>
        <li>
          <b>The camera and the microphone:</b> only when you tap Scan or Speak. No picture and no
          recording is kept. The camera&apos;s picture is read on the device. Your voice goes to the
          maker of your phone or browser, who turns it into words, so say only a medicine&apos;s
          name.
        </li>
        <li>
          <b>About customers:</b> nothing. The app does not ask for or keep a customer&apos;s
          details.
        </li>
      </ul>

      <h2>3. Why we keep it</h2>
      <ul>
        <li>To let each member of staff sign in and do their work (the agreement with them).</li>
        <li>
          To keep the pharmacy&apos;s records safe and to show who did what (the pharmacy&apos;s
          legitimate interest).
        </li>
      </ul>

      <h2>4. Who can see it</h2>
      <ul>
        <li>
          Only staff the pharmacy has invited can sign in, each with a code sent to their own email
          and their own PIN on the device.
        </li>
        <li>The admin sees the staff list and the activity log. Other staff see their own work.</li>
        <li>
          This device remembers the work emails that signed in on it, so the next sign in is one
          tap. Signing out removes the person from this device.
        </li>
        <li>
          StellaXafe&apos;s engineers reach the information only to keep the app working, and every
          such reach is recorded.
        </li>
      </ul>

      <h2>5. Where it is kept, and for how long</h2>
      <p>
        The information is kept with trusted service providers that have strong data protection
        rules, and moves between them only as the Act allows. Entries saved on a phone while the
        network is down wait on that phone until the network is back, then go to the server. Each
        pharmacy&apos;s information is kept while the pharmacy uses the app, and as long after as
        the law requires.
      </p>

      <h2>6. Your rights</h2>
      <p>Under the Act, every member of staff can ask their pharmacy to:</p>
      <ul>
        <li>show them the information kept about them;</li>
        <li>correct anything that is wrong;</li>
        <li>delete it, where the law does not require it to be kept;</li>
        <li>give it to them in a usable form;</li>
        <li>stop using it for a purpose they object to.</li>
      </ul>
      <p>
        To ask, speak to the admin of your pharmacy. You can also complain to the Nigeria Data
        Protection Commission.
      </p>

      <h2>7. If something goes wrong</h2>
      <p>
        If information reaches somebody who should not have it, the pharmacy tells the Nigeria Data
        Protection Commission within 72 hours, as the Act requires, and StellaXafe tells the
        pharmacy straight away when it finds such a problem.
      </p>
    </>
  )
}
