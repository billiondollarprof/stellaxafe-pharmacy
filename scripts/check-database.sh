#!/usr/bin/env bash
# =============================================================================
# check-database.sh: after a database change, asks Supabase itself what is
# there, and fails if anything is wrong.
#
#   1. Every migration in the repository is on the database, and no other.
#   2. Every table people can reach has RLS on (the rule that decides who sees
#      which rows).
#   3. The secret shared with Cloudflare is in the vault, once.
#   4. Supabase's own security check has no warning we have not accepted.
#
# Usage:  scripts/check-database.sh <project id>   (needs SUPABASE_ACCESS_TOKEN)
#
# Never: print a row of anybody's data, or a secret. The logs are public.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
REF="${1:?Give the project id}"
bad=0
ask() { scripts/supabase-sql.sh "$REF" "$1" | jq -r "$2"; }

# ===== 1. The migrations =====
here=$(basename -a supabase/migrations/*.sql | cut -d_ -f1 | sort)
there=$(ask "select version from supabase_migrations.schema_migrations" '.[].version' | sort)
if [ "$here" = "$there" ]; then echo "ok   migrations: $(echo "$there" | wc -l), the same as the repository"; else echo "BAD  the migrations differ"; bad=1; fi

# ===== 2. RLS on every table =====
open=$(ask "select c.oid::regclass::text as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity" '.[].t')
tables=$(ask "select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')" '.[0].n')
if [ -z "$open" ]; then echo "ok   RLS is on for all $tables tables"; else echo "BAD  no RLS on: $open"; bad=1; fi

# ===== 3. The shared secret =====
secrets=$(ask "select count(*)::int as n from vault.secrets where name = 'app_server_secret'" '.[0].n')
if [ "$secrets" = 1 ]; then echo "ok   the shared secret is in the vault"; else echo "BAD  shared secrets found: $secrets"; bad=1; fi

# ===== 4. Supabase's security check =====
# Accepted by Anthony on Rhema, 2026-10-29: it is about passwords, and these
# apps have none. Nothing else goes on this list without his yes.
# auth_otp_short_length, accepted by Anthony, 2027-01-01: the sign in code stays
# 6 digits, the usual length. It lasts 10 minutes. He may move to 8 later.
ACCEPTED='["auth_leaked_password_protection","auth_otp_short_length"]'
found=$(curl -sS --fail-with-body -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/$REF/advisors/security")
echo "$found" | jq -r --argjson ok "$ACCEPTED" '.lints[] | (if (.name as $n | $ok | index($n)) then "accepted" else .level end) + "  " + .name + "  " + .detail'
count=$(echo "$found" | jq --argjson ok "$ACCEPTED" '[.lints[] | select(.level != "INFO") | select(.name as $n | $ok | index($n) | not)] | length')
if [ "$count" = 0 ]; then echo "ok   no new security warning"; else echo "BAD  security warnings: $count"; bad=1; fi
exit $bad
