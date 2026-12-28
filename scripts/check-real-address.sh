#!/usr/bin/env bash
# =============================================================================
# check-real-address.sh: after a deploy, opens the site on its own address and
# fails if it does not answer.
#
# Why it is more than one line: Cloudflare's robot protection turned GitHub's
# computers away (403), so this check went red while the site was fine
# (Anthony, 2026-12-29: "How do we fix that so it doesn't happen again?").
# The protection stays on. This lets in the one computer running the check,
# runs the same check, and closes the door again, even when the check fails.
#
# Usage:  scripts/check-real-address.sh <address> <testing|live>
# Needs:  CLOUDFLARE_API_TOKEN with Firewall Services (edit) on stellaxafe.com.
#         Without it the check still runs, and says what is missing.
#
# Never: let in a range of addresses, leave the door open, or pass when the
# site did not answer.
# =============================================================================
set -euo pipefail
ADDRESS="${1:?Give the address}"
SITE="${2:?Say testing or live}"
# The domain's number in Cloudflare. An address, not a key.
ZONE="a8cbe95a82eb6a91b1a51121ce1af8f9"
API="${CLOUDFLARE_API:-https://api.cloudflare.com}"
RULES="$API/client/v4/zones/$ZONE/firewall/access_rules/rules"
NOTE="amaramed-$SITE-deploy-check"
TRIES="${TRIES:-12}"
PAUSE="${PAUSE:-10}"

cloudflare() { curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' "$@"; }

# ===== 1. Close the door: remove every rule this check ever made =====
# Also run at the start, in case an earlier job was stopped half way.
close_door() {
  local id
  for id in $(cloudflare "$RULES?notes=$NOTE&per_page=100" |
    jq -r --arg note "$NOTE" '.result[]? | select(.notes == $note) | .id'); do
    cloudflare -X DELETE "$RULES/$id" | jq -e '.success' > /dev/null ||
      echo "::error::Rule $id is still open in Cloudflare. Delete it by hand."
  done
}

# ===== 2. Open it for this computer only =====
open_door() {
  local ip answer
  ip=$(curl -4 -fsS "$API/cdn-cgi/trace" | sed -n 's/^ip=//p')
  [[ "$ip" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || { echo "::warning::This computer's own address was not found."; return 0; }
  answer=$(jq -n --arg ip "$ip" --arg note "$NOTE" \
    '{mode: "whitelist", configuration: {target: "ip", value: $ip}, notes: $note}' |
    cloudflare -X POST --data-binary @- "$RULES")
  if [ "$(echo "$answer" | jq -r '.success')" = true ]; then
    echo "Cloudflare lets this computer in until the check ends."
  else
    echo "::warning::Cloudflare did not let this computer in: $(echo "$answer" | jq -c '[.errors[]?.message]'). The key needs Firewall Services (edit) on stellaxafe.com."
  fi
}

trap close_door EXIT
close_door
open_door

# ===== 3. The check itself =====
for ((i = 1; i <= TRIES; i++)); do
  if curl -4 -fsS "$ADDRESS/api/health" | grep -q '"ok":true' && curl -4 -fsS -o /dev/null "$ADDRESS/sign-in/"; then
    echo "Smoke test passed: $ADDRESS"
    exit 0
  fi
  if ((i < TRIES)); then sleep "$PAUSE"; fi
done
echo "Smoke test FAILED: $ADDRESS"
exit 1
