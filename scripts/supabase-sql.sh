#!/usr/bin/env bash
# =============================================================================
# supabase-sql.sh: runs one SQL statement on a Supabase project, using only
# the access token (no database password).
#
# Usage:  scripts/supabase-sql.sh <project id> "<sql>"
#         scripts/supabase-sql.sh <project id> make-app-secret
#         scripts/supabase-sql.sh <project id> read-app-secret
# The answer is printed as JSON, except read-app-secret, which prints the
# secret itself. Used by the GitHub jobs, which give it SUPABASE_ACCESS_TOKEN.
#
# app_server_secret is the one password Cloudflare and Supabase share, so a
# setup code works (Anthony's yes, 2026-12-28). make-app-secret makes it once and
# leaves an existing one alone, so running it again changes nothing.
#
# Never: print the secret into a log. The repository is public, and so are its
# logs. Whoever calls read-app-secret hides it with ::add-mask:: first.
# =============================================================================
set -euo pipefail
REF="${1:?Give the project id}"
SQL="${2:?Give the SQL}"

# ===== 1. Ask Supabase. Its error words are shown, never what was sent. =====
run() {
  jq -n --arg query "$1" '{query: $query}' |
    curl -sS --fail-with-body -X POST \
      -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' \
      --data-binary @- "https://api.supabase.com/v1/projects/$REF/database/query"
}

# ===== 2. The two named jobs, or the SQL as given =====
case "$SQL" in
  make-app-secret)
    run "select count(vault.create_secret('$(openssl rand -hex 32)', 'app_server_secret'))
         where not exists (select 1 from vault.secrets where name = 'app_server_secret')" > /dev/null
    echo "The shared secret is in the vault."
    ;;
  read-app-secret)
    run "select decrypted_secret from vault.decrypted_secrets where name = 'app_server_secret'" |
      jq -er '.[0].decrypted_secret'
    ;;
  *) run "$SQL" ;;
esac
