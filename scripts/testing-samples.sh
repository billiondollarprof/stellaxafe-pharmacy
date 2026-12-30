#!/usr/bin/env bash
# =============================================================================
# testing-samples.sh: puts the 10 sample medicines, the switch for changing one's
# own role (request 387) and 4 months of sample sales (request 388) on the
# testing database.
#
# Usage:  scripts/testing-samples.sh      (needs SUPABASE_ACCESS_TOKEN)
#
# Never: take a site to run on. It only knows testing.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
REF=$(jq -er '.testing.supabase' ops/sites.json)
scripts/supabase-sql.sh "$REF" "$(cat ops/testing/samples.sql)"
scripts/supabase-sql.sh "$REF" "$(cat ops/testing/sample-sales.sql)"
