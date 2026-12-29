#!/usr/bin/env bash
# =============================================================================
# email-code.sh: makes Supabase send a 6 digit code, through Resend, instead of
# its own email with a link (Anthony, 2026-12-29: "so that it becomes 6 digits").
#
# Why: an emailed link opens another browser and works once, so a phone's
# preview can use it up. A code is typed on the page the person is already on.
#
# Usage:  scripts/email-code.sh <testing|live>
# Needs:  SUPABASE_ACCESS_TOKEN, and RESEND_API_KEY (a key that may only send).
#
# Never: print the key or the settings. Supabase's answer holds secrets, so
# only the few settings named at the end are shown.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="${1:?Say testing or live}"
: "${RESEND_API_KEY:?This site has no Resend key in GitHub yet}"
export RESEND_API_KEY
REF=$(jq -er --arg s "$SITE" '.[$s].supabase' ops/sites.json)
URL="${SUPABASE_API:-https://api.supabase.com}/v1/projects/$REF/config/auth"
ask() { curl -sS --fail -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' "$@"; }

# ===== 1. The email, without the note to ourselves at the top =====
design=$(sed '1,/^-->/d' ops/email-templates/sign-in-code.html)
[[ "$design" == *'{{ .Token }}'* && "$design" != *ConfirmationURL* ]] ||
  { echo "::error::The email design must hold the code, and no link."; exit 1; }

# ===== 1b. Can this key send? Asked before anything changes =====
# To Resend's own test address, so no person gets it.
if [ -z "${SUPABASE_API:-}" ]; then
  sent=$(curl -sS https://api.resend.com/emails -H "Authorization: Bearer $RESEND_API_KEY" -H 'Content-Type: application/json' \
    -d '{"from":"amaraMED <no-reply@stellaxafe.com>","to":["delivered@resend.dev"],"subject":"amaraMED key check","text":"The key can send."}')
  echo "$sent" | jq -e '.id' > /dev/null ||
    { echo "::error::Resend refused this key: $(echo "$sent" | jq -r '.message // "no reason given"'). Nothing was changed."; exit 1; }
  echo "The Resend key can send from stellaxafe.com."
fi

# ===== 2. Resend as the sender, a 6 digit code, 10 minutes =====
# The same design for a first sign in (confirmation) and every one after.
jq -n --arg design "$design" '{
  smtp_host: "smtp.resend.com", smtp_port: "465", smtp_user: "resend",
  smtp_pass: env.RESEND_API_KEY,
  smtp_admin_email: "no-reply@stellaxafe.com", smtp_sender_name: "amaraMED",
  mailer_otp_length: 6, mailer_otp_exp: 600, rate_limit_email_sent: 30,
  mailer_subjects_magic_link: "Your amaraMED sign in code",
  mailer_templates_magic_link_content: $design,
  mailer_subjects_confirmation: "Your amaraMED sign in code",
  mailer_templates_confirmation_content: $design
}' | ask -X PATCH --data-binary @- "$URL" > /dev/null

# ===== 3. Read it back: did Supabase keep it? =====
ask "$URL" | jq -er --arg design "$design" '
  if .smtp_host == "smtp.resend.com" and .smtp_admin_email == "no-reply@stellaxafe.com"
    and .mailer_otp_length == 6 and .mailer_otp_exp == 600
    and (.mailer_templates_magic_link_content | contains("{{ .Token }}"))
    and (.mailer_templates_confirmation_content | contains("{{ .Token }}"))
  then "Sender: \(.smtp_sender_name) <\(.smtp_admin_email)> by \(.smtp_host). Code: \(.mailer_otp_length) digits, \(.mailer_otp_exp) seconds. Emails an hour: \(.rate_limit_email_sent)."
  else empty end' || { echo "::error::Supabase did not keep the email settings."; exit 1; }
