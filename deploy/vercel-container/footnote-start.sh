#!/bin/sh
# Starts Footnote's service in a Vercel container function (Dockerfile.vercel). An instance shares
# no disk with the others, so the key that signs agents' tokens comes from the environment
# (FOOTNOTE_OAUTH_SIGNING_KEY, a PEM) and is written to a file only this user reads, the same on
# every instance. The service reads the file, never the variable. Without the key the agents'
# login server stays off.
set -eu
keys=/tmp/footnote
umask 077
mkdir -p "$keys"
if [ -n "${FOOTNOTE_OAUTH_SIGNING_KEY:-}" ]; then
  printf '%s\n' "$FOOTNOTE_OAUTH_SIGNING_KEY" > "$keys/oauth-key.pem"
  export FOOTNOTE_OAUTH_SIGNING_KEY_FILE="$keys/oauth-key.pem"
else
  export FOOTNOTE_LOGIN_SERVER="${FOOTNOTE_LOGIN_SERVER:-off}"
fi
unset FOOTNOTE_OAUTH_SIGNING_KEY
# Each instance makes its own dev key, which no caller has; only /tmp is sure to be writable.
export MCP_DEV_KEY_FILE="$keys/mcp-dev-key.pem"
exec node /app/src/server/main.ts
