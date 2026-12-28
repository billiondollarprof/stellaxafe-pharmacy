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

# Supabase's log, newest first. The kind of browser only, never the address,
# the email or the link. Supabase's own error words are left out too.
echo "== Sign in requests, newest first"
sql="select timestamp, log_attributes['request.method'] as method, log_attributes['request.path'] as path,
  log_attributes['response.status_code'] as status, log_attributes['request.headers.user_agent'] as browser
  from logs where source = 'edge_logs' and (path like '/auth/v1/%' or path like '/rest/v1/rpc/my_setup%')
  order by timestamp desc limit 60"
curl -sS -G -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" --data-urlencode "sql=$sql" \
  --data-urlencode "iso_timestamp_start=$(date -u -d '-6 hours' +%Y-%m-%dT%H:%M:00Z)" \
  --data-urlencode "iso_timestamp_end=$(date -u +%Y-%m-%dT%H:%M:00Z)" \
  "https://api.supabase.com/v1/projects/$REF/analytics/endpoints/logs" |
  jq -r 'if (.result | type) == "array" then .result[] |
    [(.timestamp | tostring), .method, .path, .status,
     ((.browser // "") as $b | if $b == "" then "no browser named"
      elif ($b | test("CriOS")) then "Chrome on iPad or iPhone"
      elif ($b | test("GSA/|Gmail")) then "Google app"
      elif ($b | test("GoogleImageProxy|bot|Bot")) then "robot"
      elif ($b | test("Version/.*Safari")) then "Safari"
      elif ($b | test("AppleWebKit.*Mobile/")) then "a page inside an app"
      elif ($b | test("Chrome")) then "Chrome" else "other" end)] | @tsv
    else "The log could not be read: \((.message // .error // "no reason given") | tostring | .[0:200])" end'
