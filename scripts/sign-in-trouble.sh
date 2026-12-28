#!/usr/bin/env bash
# =============================================================================
# sign-in-trouble.sh: shows what Supabase did with the last sign in emails and
# links, so a sign in that goes wrong can be explained. It changes nothing.
#
# Usage:  scripts/sign-in-trouble.sh <testing|live>  (needs SUPABASE_ACCESS_TOKEN)
#
# Never: print an email, an internet address, a person's id or a link. The logs
# are public, so only times, paths, statuses and error codes come out.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
REF=$(jq -er --arg s "${1:?Say testing or live}" '.[$s].supabase' ops/sites.json)

echo "== Accounts (times only)"
scripts/supabase-sql.sh "$REF" "select created_at, confirmation_sent_at, email_confirmed_at, recovery_sent_at, last_sign_in_at,
  (select count(*) from auth.sessions s where s.user_id = u.id) as sessions from auth.users u order by created_at desc limit 5" | jq -c '.[]'
echo "== Setup codes (times only)"
scripts/supabase-sql.sh "$REF" "select id, created_at, given_at, redeemed_at, finished_at from private.setup_codes order by id desc limit 5" 2>&1 | jq -c '.[]?' || true

echo "== Requests to sign in, newest first"
sql="select timestamp, event_message from auth_logs order by timestamp desc limit 100"
from=$(date -u -d '-3 hours' +%Y-%m-%dT%H:%M:%SZ)
to=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -sS -G -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  --data-urlencode "sql=$sql" --data-urlencode "iso_timestamp_start=$from" --data-urlencode "iso_timestamp_end=$to" \
  "https://api.supabase.com/v1/projects/$REF/analytics/endpoints/logs.all" |
  jq -r 'if .result then .result[] | (.event_message | fromjson? // {}) |
    select(.path != null and (.path | test("verify|otp|token|signup|user|magiclink"))) |
    [.time, .method, (.path | split("?")[0]), (.status // ""), (.error_code // ""), (.action // ""),
     ((.error // .msg // "") | tostring | gsub("[^ ]+@[^ ]+"; "(email)") | gsub("[0-9]+(\\.[0-9]+){3}"; "(address)") | .[0:110])] | @tsv
    else "The log could not be read." end'
