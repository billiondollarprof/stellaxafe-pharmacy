/*
 * app/screen/layout.tsx: the name, icon and manifest of the customer's screen,
 * so it installs by itself, apart from the app (request 374, Anthony,
 * 2026-12-29: "of which they can install it separately, or it's a slug").
 *
 * Never: add anything to the page here.
 */
import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand/brand'

export const metadata: Metadata = {
  title: `Customer’s screen · ${BRAND.name}`,
  manifest: '/screen.webmanifest',
  appleWebApp: { capable: true, title: 'Customer', statusBarStyle: 'black-translucent' },
}

export default function ScreenLayout({ children }: { children: React.ReactNode }) {
  return children
}
