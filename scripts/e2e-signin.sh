#!/usr/bin/env bash
# =============================================================================
# e2e-signin.sh: start a throwaway Supabase, start two made up pharmacies,
# build the app against it, serve it, and run scripts/e2e-signin.mjs.
#
# Runs in CI (GitHub's computer). Needs Docker and the Supabase CLI.
#
# Never: run against the pharmacy's real projects. Everything here is local and
# thrown away when the job ends.
# =============================================================================
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

# ===== 1. Throwaway Supabase: database, sign in, API, live updates and the mailbox =====
supabase start -x studio,storage-api,imgproxy,edge-runtime,logflare,vector,postgres-meta,supavisor
eval "$(supabase status -o env)"
KEY="${PUBLISHABLE_KEY:-${ANON_KEY:-}}"
SECRET="${SERVICE_ROLE_KEY:-${SECRET_KEY:-}}"
MAILPIT="${MAILPIT_URL:-${INBUCKET_URL:-http://127.0.0.1:54324}}"
test -n "$KEY" && test -n "$SECRET" || { echo "Local keys not found"; exit 1; }

# ===== 2. Two made up pharmacies, each with an owner =====
# A pharmacy is started by StellaXafe only (private.start_pharmacy, the
# service role), which invites its owner. Each owner then gets a sign in
# account, and becomes staff the first time they sign in.
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
set role service_role;
select private.start_pharmacy('Made Up Pharmacy A', 'owner.a@test.pharmacy', 'Test Owner A');
select private.start_pharmacy('Made Up Pharmacy B', 'owner.b@test.pharmacy', 'Test Owner B');
reset role;
SQL

# ===== 3. Build the app against the throwaway Supabase and serve it =====
NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$KEY" npm run build
python3 -m http.server 3000 --bind 127.0.0.1 --directory web/out > /dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT

# ===== 4. Walk through sign in =====
APP_URL="http://127.0.0.1:3000" MAILPIT_URL="$MAILPIT" node scripts/e2e-signin.mjs
