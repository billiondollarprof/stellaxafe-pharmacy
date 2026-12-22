/*
 * lib/auth/roles.ts: how each staff role is written on screen.
 *
 * Why: the database stores roles as short codes (admin, pharmacist, sales, store_keeper).
 * Staff read words ("Admin", "Pharmacist", "Sales").
 *
 * Never: decide access from these words. Access is decided in the database.
 */

// ===== 1. The words for each role =====
const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  pharmacist: 'Pharmacist',
  sales: 'Sales',
  store_keeper: 'Store keeper',
}

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role
}

// The roles the admin can give, in the order they show on the invite form.
export const ROLES = ['pharmacist', 'sales', 'store_keeper', 'admin'] as const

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
