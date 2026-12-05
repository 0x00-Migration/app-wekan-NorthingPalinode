#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
package=${1:-.acde}
profile=$(mktemp -d "${TMPDIR:-/tmp}/wekan-check.XXXXXXXX")
pid=
cleanup() {
  if [[ -n "$pid" ]]; then
    kill -TERM "$pid" 2>/dev/null || true
    wait "$pid" || true
  fi
  rm -rf -- "$profile"
}
trap cleanup EXIT
mkdir -m 700 "$profile/sockets"
ACDE_APP_DATA="$profile/data" ACDE_APP_SOCKETS="$profile/sockets" PORT=3000 \
  bun "$package/backend/src/server.js" > "$profile/backend.log" 2>&1 &
pid=$!
socket="$profile/sockets/3000.sock"

for ((attempt=0; attempt<120; attempt++)); do
  if [[ $(curl --noproxy "*" --silent --unix-socket "$socket" -o /dev/null -w "%{http_code}" http://localhost/__dopame_ready) == 204 ]] && curl --noproxy '*' --silent --fail --unix-socket "$socket" http://localhost/ -o "$profile/index.html"; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  sleep .25
done
if [[ ! -s "$profile/index.html" ]]; then
  cat "$profile/backend.log"
  exit 1
fi

grep -Fq 'src="/dopame-bridge.js"' "$profile/index.html"
client=$(sed -nE 's/.*src="(\/[a-f0-9]{40}\.js\?meteor_js_resource=true)".*/\1/p' "$profile/index.html")
test -n "$client"
curl --noproxy '*' --silent --fail --unix-socket "$socket" "http://localhost$client" -o "$profile/client.js"
grep -Fq 'globalThis.dopameConfirm' "$profile/client.js"
if grep -Fq 'fonts.gstatic.com/s/inter/v20' "$profile/client.js"; then
  echo 'The WeKan client still requires a remote Inter font.' >&2
  exit 1
fi
test "$(stat -c '%a' "$socket")" = 600
test -s "$profile/data/sqlite/wekan.sqlite"
echo 'PASS cold boot on a private Unix socket, SQLite startup and serving the patched Meteor client'
