#!/usr/bin/env bash
# =============================================================================
# testing-samples.sh: puts the 10 sample medicines, and the switch for changing
# one's own role, on the testing database (request 387).
#
# Usage:  scripts/testing-samples.sh      (needs SUPABASE_ACCESS_TOKEN)
#
# Never: take a site to run on. It only knows testing.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
REF=$(jq -er '.testing.supabase' ops/sites.json)
scripts/supabase-sql.sh "$REF" "$(cat ops/testing/samples.sql)"
