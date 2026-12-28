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
from=$(date -u -d '-6 hours' +%Y-%m-%dT%H:%M:%SZ)
to=$(date -u +%Y-%m-%dT%H:%M:%SZ)
logs() {
  curl -sS -G -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
    --data-urlencode "sql=$1" --data-urlencode "iso_timestamp_start=$from" --data-urlencode "iso_timestamp_end=$to" \
    "https://api.supabase.com/v1/projects/$REF/analytics/endpoints/logs.all"
}
# Only the words Supabase uses for its own error, with addresses taken out.
hide='gsub("[^ \"]+@[^ \"]+"; "(email)") | gsub("[0-9]+(\\.[0-9]+){3}"; "(address)")'
answer=$(logs "select timestamp, event_message from auth_logs order by timestamp desc limit 200")
echo "$answer" | jq -r 'if (.result | type) == "array" then
    "\(.result | length) lines",
    (.result[] | .timestamp as $t | (.event_message | fromjson? // {}) | select(.path != null) |
    select(.path | test("verify|otp|token|user|logout")) |
    [($t | tostring), .method, (.path | split("?")[0]), (.status // ""), (.error_code // ""), (.action // ""),
     (((.error // .msg // "") | tostring | '"$hide"')[0:110])] | @tsv)
  else "The log could not be read: \(((.message // .error // .) | tostring | '"$hide"')[0:300])" end'

# What asked: a phone, a preview, a robot. The kind of browser, no address.
echo "== Links opened, newest first (kind of browser)"
answer=$(logs "select t.timestamp, r.method, r.path, s.status_code, h.user_agent from edge_logs t cross join unnest(t.metadata) m cross join unnest(m.request) r cross join unnest(r.headers) h cross join unnest(m.response) s where r.path like '/auth/v1/%' or r.path like '/rest/v1/rpc/my_setup%' order by t.timestamp desc limit 60")
echo "$answer" | jq -r 'if (.result | type) == "array" then
    (.result[] | [(.timestamp | tostring), .method, .path, .status_code, ((.user_agent // "none")[0:130])] | @tsv)
  else "The log could not be read: \(((.message // .error // .) | tostring | '"$hide"')[0:300])" end'
