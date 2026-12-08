/*
 * scripts/screens/screens-list.cjs: every screen of the app, with the text
 * that shows it has loaded, and who should open it. Used by the layout
 * check (scripts/overflow-audit.cjs) and the click-through check
 * (scripts/screens/clickthrough.cjs). Add a screen here when it is built.
 *
 * Fields: path, waitFor (text that shows it loaded), role (owner, the
 * default, pharmacist or sales), press (a button to press first), mustSee
 * (text that must be on the screen), extra (made up rows by part of a URL).
 *
 * Never: put a real person's details here. Made up data only.
 */
const hoursAgo = (hours) => new Date(Date.now() - hours * 3600 * 1000).toISOString()

// A made up invitation, waiting.
const INVITES = [
  {
    id: 1,
    email: 'bisi.ade@example.com',
    full_name: 'Bisi Ade',
    role: 'pharmacist',
    status: 'waiting',
    created_at: hoursAgo(2),
    expires_at: new Date(Date.now() + 70 * 3600 * 1000).toISOString(),
    token: 'made-up-token',
  },
]

// A made up second person on the staff list.
const PHARMACIST = {
  id: '00000000-0000-0000-0000-0000000000e2',
  full_name: 'Bisi Ade',
  email: 'bisi.ade@example.com',
  role: 'pharmacist',
  can_admin: false,
  is_active: true,
  revoked_at: null,
}

module.exports.SCREENS = [
  // Home is different for every role.
  { path: '/', waitFor: 'Made Up Pharmacy', mustSee: ['Invite staff'] },
  { path: '/', waitFor: 'Made Up Pharmacy', role: 'pharmacist', mustSee: ['Stock in'] },
  { path: '/', waitFor: 'Made Up Pharmacy', role: 'sales', mustSee: ['Sell', 'Stock'] },
  {
    path: '/',
    waitFor: 'Made Up Pharmacy',
    role: 'store_keeper',
    mustSee: ['Stock in', 'Orders'],
  },
  // Staff, for the owner: the list, then Invite, then Activity.
  {
    path: '/admin/',
    waitFor: 'Staff (',
    extra: { __staffList: [PHARMACIST] },
    mustSee: ['Bisi Ade'],
  },
  {
    path: '/admin/',
    waitFor: 'Staff (',
    press: 'Invite',
    extra: { 'rest/v1/staff_invites': INVITES },
    mustSee: ['Invite a new staff member', 'Send invitation', 'Copy link'],
  },
  { path: '/admin/', waitFor: 'Staff (', press: 'Activity', mustSee: ['Chioma Eze'] },
  { path: '/install/', waitFor: 'Get Pharmacy on every device', mustSee: ['Back to the app'] },
  // The two documents, open without signing in.
  { path: '/privacy/', waitFor: 'Your rights' },
  { path: '/terms/', waitFor: 'Your account is yours alone' },
]
