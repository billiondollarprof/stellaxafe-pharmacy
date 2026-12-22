#!/usr/bin/env bash
# =============================================================================
# e2e-signin.sh: start a throwaway Supabase, make two setup codes,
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

# ===== 2. The Worker's secret, and two setup codes =====
# A place is opened with a setup code from StellaXafe only (the service
# role). Both made up pharmacies are opened with one, through the real setup
# screen, by scripts/e2e-signin.mjs. Everything here is thrown away.
APP_SERVER_SECRET="$(openssl rand -hex 32)"
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -o /dev/null -v secret="$APP_SERVER_SECRET" <<'SQL'
select vault.create_secret(:'secret', 'app_server_secret');
SQL
make_code() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 -qtA -c "set role service_role" -c "select private.make_setup_code('$1')"
}
SETUP_CODE_A="$(make_code 'Made Up Pharmacy A')"
SETUP_CODE_B="$(make_code 'Made Up Pharmacy B')"

# ===== 3. Build the app against the throwaway Supabase and serve it =====
NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$KEY" npm run build
python3 -m http.server 3000 --bind 127.0.0.1 --directory web/out > /dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT

# ===== 4. Walk through sign in =====
APP_URL="http://127.0.0.1:3000" MAILPIT_URL="$MAILPIT" \
  API_URL="$API_URL" PUBLIC_KEY="$KEY" APP_SERVER_SECRET="$APP_SERVER_SECRET" \
  SETUP_CODE_A="$SETUP_CODE_A" SETUP_CODE_B="$SETUP_CODE_B" \
  node --experimental-strip-types scripts/e2e-signin.mjs
