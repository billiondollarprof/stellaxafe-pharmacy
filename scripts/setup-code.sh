#!/usr/bin/env bash
# =============================================================================
# setup-code.sh: makes one setup code for a new place, and prints it scrambled.
#
# Usage:  scripts/setup-code.sh <testing|live> "<label>" "<public key, base64>"
#         (needs SUPABASE_ACCESS_TOKEN)
# Read it with the other half of the key:
#   echo "<the scrambled line>" | base64 -d |
#     openssl pkeyutl -decrypt -inkey private.pem -pkeyopt rsa_padding_mode:oaep
#
# Never: print the code itself. The logs are public.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="${1:?Say testing or live}"
LABEL="${2:?Say who the code is for}"
KEY="${3:?Give the public key}"
[[ "$LABEL" =~ ^[A-Za-z0-9\ -]{3,60}$ ]] || { echo "::error::The label is 3 to 60 letters, numbers and spaces."; exit 1; }
REF=$(jq -er --arg s "$SITE" '.[$s].supabase' ops/sites.json)
pem=$(mktemp)
trap 'rm -f "$pem"' EXIT

# ===== 1. The key first, so no code is made that nobody can read =====
echo "$KEY" | base64 -d > "$pem"
openssl pkey -pubin -in "$pem" -noout

# ===== 2. Make the code, hide it from the log, and scramble it =====
code=$(scripts/supabase-sql.sh "$REF" "select private.make_setup_code('$LABEL') as code" | jq -er '.[0].code')
echo "::add-mask::$code"
echo "SCRAMBLED $(printf '%s' "$code" | openssl pkeyutl -encrypt -pubin -inkey "$pem" -pkeyopt rsa_padding_mode:oaep | base64 -w0)"
