#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
package=${1:-.acde}
profile=$(mktemp -d "${TMPDIR:-/tmp}/wekan-check.XXXXXXXX")
pid=
secondary=
separate=
cleanup() {
  for child in "$separate" "$secondary"; do
    [[ -z "$child" ]] || kill -TERM "$child" 2>/dev/null || true
  done
  for child in "$separate" "$secondary"; do
    [[ -z "$child" ]] || wait "$child" || true
  done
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
[[ -S "$socket" && ! -L "$socket" ]]
test "$(stat -L -c '%a' "$socket")" = 600
test -s "$profile/data/sqlite/wekan.sqlite"
echo 'PASS cold boot on a private Unix socket, SQLite startup and serving the patched Meteor client'

wait_ready() {
  local socket_path=$1
  for ((attempt=0; attempt<100; attempt++)); do
    if [[ $(curl --noproxy '*' --silent --max-time 2 --unix-socket "$socket_path" -o /dev/null -w '%{http_code}' http://localhost/__dopame_ready) == 204 ]] &&
      curl --noproxy '*' --silent --fail --max-time 2 --unix-socket "$socket_path" http://localhost/ -o "$profile/ready.html" &&
      ! grep -Fq 'wekan-launch-status' "$profile/ready.html"; then return; fi
    sleep .25
  done
  return 1
}

ACDE_APP_DATA="$profile/data" ACDE_APP_SOCKETS="$profile/sockets" PORT=3000 \
  bun "$package/backend/src/server.js" > "$profile/secondary.log" 2>&1 &
secondary=$!
sleep 1
kill -0 "$secondary"
kill -TERM "$secondary"
wait "$secondary"
secondary=
python3 tests/check-handoff.py seed "$socket" "$profile/test-state.json"
initial_inode=$(stat -c '%i' "$socket")
rm -- "$socket"
wait_ready "$socket"
test "$(stat -c '%i' "$socket")" = "$initial_inode"
rm -r -- "$profile/sockets"
wait_ready "$socket"
[[ -S "$socket" && ! -L "$socket" ]]
echo 'PASS closing a second window and removing its route leaves the first window online'

mkdir -m 700 "$profile/other-window"
ACDE_APP_DATA="$profile/data" ACDE_APP_SOCKETS="$profile/other-window" PORT=3000 \
  bun "$package/backend/src/server.js" > "$profile/separate.log" 2>&1 &
separate=$!
other_socket="$profile/other-window/3000.sock"
wait_ready "$other_socket"
python3 tests/check-handoff.py peer "$other_socket" "$profile/test-state.json"
kill -TERM "$pid"
wait "$pid"
pid=
if ! wait_ready "$other_socket"; then
  cat "$profile/separate.log"
  exit 1
fi
grep -Fq 'src="/dopame-bridge.js"' "$profile/ready.html"
test -s "$profile/data/sqlite/wekan.sqlite"
python3 tests/check-handoff.py takeover "$other_socket" "$profile/test-state.json"
echo 'PASS an independently routed window takes over when the service-owning window closes'

old_services=()
for child in $(ps --ppid "$separate" -o pid=); do
  executable=$(readlink "/proc/$child/exe" || true)
  case "${executable##*/}" in
    node|ferretdb) old_services+=("$child") ;;
  esac
done
test "${#old_services[@]}" -eq 2
ACDE_APP_DATA="$profile/data" ACDE_APP_SOCKETS="$profile/other-window" PORT=3000 \
  bun "$package/backend/src/server.js" > "$profile/after-crash.log" 2>&1 &
secondary=$!
kill -KILL "$separate"
wait "$separate" 2>/dev/null || true
separate=
if ! wait_ready "$other_socket"; then
  cat "$profile/after-crash.log"
  exit 1
fi
for old_service in "${old_services[@]}"; do
  state=$(ps -o stat= -p "$old_service" || true)
  [[ -z "$state" || "$state" == Z* ]]
done
test -s "$profile/data/sqlite/wekan.sqlite"
python3 tests/check-handoff.py restart "$other_socket" "$profile/test-state.json"
echo 'PASS SIGKILL stops both old services before a new owner opens the SQLite database'
