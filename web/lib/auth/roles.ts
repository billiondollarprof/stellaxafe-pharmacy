/*
 * lib/auth/roles.ts: how each staff role is written on screen.
 *
 * Why: the database stores roles as short codes (owner, admin, pharmacist, sales, store_keeper).
 * Staff read words ("Admin", "Pharmacist", "Sales").
 *
 * Never: decide access from these words. Access is decided in the database.
 */

// ===== 1. The words for each role =====
const ROLE_LABELS: Record<string, string> = {
  owner: 'Store owner',
  admin: 'Admin',
  pharmacist: 'Pharmacist',
  sales: 'Sales',
  store_keeper: 'Store keeper',
}

// A person is their role first; admin access comes after it ("Pharmacist, with
// admin access"). Somebody with no other role is just "Admin" (Anthony,
// 2026-12-22, request 357).
// The admin and the store owner always have admin access (request 387).
export const alwaysAdmin = (role: string) => role === 'admin' || role === 'owner'

export function roleLabel(role: string, canAdmin = false): string {
  const words = ROLE_LABELS[role] ?? role
  return canAdmin && !alwaysAdmin(role) ? `${words}, with admin access` : words
}

// ===== 2. Two letters for the round name badge, e.g. "Chioma Eze" -> "CE" =====
export function initials(name: string): string {
  const parts = name
    .replace(/^(dr|pharm)\.?\s+/i, '')
    .trim()
    .split(/\s+/)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}
