#!/usr/bin/env bash
# =============================================================================
# sign-in-address.sh: tells Supabase the site's own address, so the link in a
# sign in email opens amaraMED (Anthony's yes for testing, 2026-12-29).
#
# Usage:  scripts/sign-in-address.sh <testing|live>  (needs SUPABASE_ACCESS_TOKEN)
#
# Never: change any other sign in setting, or print the settings. Some of them
# are secrets. Only the address is shown.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="${1:?Say testing or live}"
REF=$(jq -er --arg s "$SITE" '.[$s].supabase' ops/sites.json)
ADDRESS=$(jq -er --arg s "$SITE" '.[$s].address' ops/sites.json)
URL="https://api.supabase.com/v1/projects/$REF/config/auth"
ask() { curl -sS --fail -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' "$@"; }

echo "Before: $(ask "$URL" | jq -r '.site_url')"
jq -n --arg url "$ADDRESS" '{site_url: $url}' | ask -X PATCH --data-binary @- "$URL" > /dev/null
now=$(ask "$URL" | jq -r '.site_url')
echo "Now:    $now"
[ "$now" = "$ADDRESS" ] || { echo "::error::Supabase did not keep the address."; exit 1; }
