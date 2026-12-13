#!/usr/bin/env bash
# Manual integration harness. Both the relay and the model provider bind to loopback.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
case "$1" in
  browser) export TEST_LOGIN_SCOPE=1; checks=(test/scan.mjs test/browser.mjs test/scope-browser.mjs test/actions.mjs) ;;
  history) export POCKET_LONG_TEST=1; checks=(test/experience.mjs) ;;
  screenshots) export POCKET_LONG_TEST=1 POCKET_GALLERY=1 TEST_LOGIN_SCOPE=1; checks=(tools/screenshots.mjs) ;;
  *) echo 'Choose browser, history, or screenshots.' >&2; exit 2 ;;
esac
lab=$(mktemp -d -t pocket-lab.XXXXXXXX)
export CODEX_WEB_REMOTE_HOME="$lab/config-local" CODEX_WEB_REMOTE_STATE="$lab/state-local"
export XDG_CONFIG_HOME="$lab/xdg" WRANGLER_SEND_METRICS=false NO_COLOR=1 SYNTHETIC=1
mkdir -p tmp/shots "$XDG_CONFIG_HOME"
worker=''
harness=''
cleanup() {
  if [[ -n "$harness" ]]; then kill -TERM "$harness" 2>/dev/null || true; wait "$harness" 2>/dev/null || true; fi
  if [[ -n "$worker" ]]; then kill -TERM -- "-$worker" 2>/dev/null || true; wait "$worker" 2>/dev/null || true; fi
  node -e 'const fs=require("node:fs");const p=process.argv[1];if(/\/pocket-lab\.[A-Za-z0-9]{8}$/.test(p))fs.rmSync(p,{recursive:true,force:true,maxRetries:5});' "$lab"
}
trap cleanup EXIT
node test/init-lab.mjs
setsid node_modules/.bin/wrangler dev --local --ip 127.0.0.1 --port 18427 --inspector-port 19384 \
  --env-file "$lab/local.env" --show-interactive-dev-session=false --persist-to "$lab/edge" >"$lab/worker.log" 2>&1 &
worker=$!
for ((i=0;i<55;i++)); do
  if ! kill -0 "$worker" 2>/dev/null; then tail -15 "$lab/worker.log"; exit 1; fi
  if curl -fsS --max-time 1 -o /dev/null http://127.0.0.1:18427/ 2>/dev/null; then break; fi
  sleep .3
done
node test/ui-fixture.mjs >"$lab/fixture.log" 2>&1 &
harness=$!
ready=0
for ((i=0;i<165;i++)); do
  if ! kill -0 "$harness" 2>/dev/null; then tail -15 "$lab/fixture.log"; exit 1; fi
  if [[ -S "$CODEX_WEB_REMOTE_STATE/control.sock" ]] && node --input-type=module -e "import {control} from './host/state.js';process.exit((await control({action:'status'})).ready?0:1)" 2>/dev/null; then
    ready=1;break
  fi
  sleep .4
done
if [[ "$ready" != 1 ]]; then tail -10 "$lab/worker.log" "$lab/fixture.log"; exit 1; fi
for check in "${checks[@]}"; do node "$check"; done
