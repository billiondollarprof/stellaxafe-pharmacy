/*
 * components/brand/Logo.tsx: amaraMED's round mark.
 *
 * Why: the sign in card, the lock screen, the install cards and the top bar
 * all show the same mark: two blue arcs with a cross at the tip (Anthony,
 * 2026-12-29, option A). On a white place it is the blue one, and on a blue
 * place the white one (request 381, the same day), so it always stands out.
 * Drawn by scripts/brand-icons.cjs.
 *
 * Never: stretch it out of its circle, or recolour it here.
 */
import { BRAND } from '@/lib/brand/brand'

export default function Logo({
  size,
  on,
  className,
}: {
  size: number
  // The colour of the place it sits on.
  on: 'white' | 'blue'
  className?: string
}) {
  return (
    // A plain picture: the app is a static export, so there is no image server.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={on === 'white' ? '/logo-blue.svg' : '/logo.svg'}
      alt={BRAND.name}
      width={size}
      height={size}
      className={className}
      style={{ borderRadius: '50%', display: 'block', flexShrink: 0 }}
    />
  )
}
