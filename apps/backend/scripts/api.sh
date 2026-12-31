#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# A tiny helper for testing the API by hand with curl. Works in bash and zsh.
# Load it into your terminal (from the AuthProject folder) with:
#     source apps/backend/scripts/api.sh
# Then you can type short commands like:
#     csrf
#     call POST /auth/signup '{"email":"alice@example.com","password":"..."}'
# ─────────────────────────────────────────────────────────────────────────────

API="${API:-http://localhost:4000/api}"                 # where the backend runs
MAILPIT="${MAILPIT:-http://localhost:8025}"             # where Mailpit runs
JAR="${JAR:-/tmp/authproject-cookies.txt}"              # the file curl keeps cookies in (= one "browser")

# csrf → asks GET /auth/session for a CSRF token and remembers it in $CSRF.
# Only a signed-in browser gets one; a guest needs none (run it again after signing in).
csrf() {
  CSRF=$(curl -s -b "$JAR" -c "$JAR" "$API/auth/session" | jq -r '.csrfToken // empty')
  if [ -n "$CSRF" ]; then echo "CSRF token saved: ${CSRF:0:12}…"; else echo "No CSRF token: you are a guest (none needed)."; fi
}

# call METHOD PATH [JSON_BODY] → sends a request with your cookies (+ the CSRF token, if you have one).
# Prints: the status line, any Set-Cookie lines, and the JSON body (pretty).
call() {
  local method="$1" route="$2" body="${3:-}"   # (not "path": in zsh that name is special)
  local response
  if [ -n "$body" ]; then
    response=$(curl -s -b "$JAR" -c "$JAR" -X "$method" -D /tmp/authproject-headers.txt \
      ${CSRF:+-H} ${CSRF:+"X-CSRF-Token: $CSRF"} -H 'Content-Type: application/json' -d "$body" "$API$route")
  else
    response=$(curl -s -b "$JAR" -c "$JAR" -X "$method" -D /tmp/authproject-headers.txt \
      ${CSRF:+-H} ${CSRF:+"X-CSRF-Token: $CSRF"} "$API$route")
  fi
  head -n 1 /tmp/authproject-headers.txt | tr -d '\r'
  grep -i '^set-cookie' /tmp/authproject-headers.txt | tr -d '\r' | sed 's/^/  /'
  echo "$response" | jq . 2>/dev/null || echo "$response"
}

# lastcode → reads the newest email in Mailpit and prints the 6-digit code from its subject.
lastcode() {
  curl -s "$MAILPIT/api/v1/messages?limit=1" | jq -r '.messages[0].Subject' | grep -oE '[0-9]{6}'
}

# newbrowser → forget all cookies (like opening a fresh private window).
newbrowser() { rm -f "$JAR"; unset CSRF; echo "Cookies cleared: you are a brand-new browser."; }

echo "api.sh loaded → API=$API  JAR=$JAR"
