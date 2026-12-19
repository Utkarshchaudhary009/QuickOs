#!/usr/bin/env bash
# Phase 0 runtime spike orchestrator. Runs on a GitHub Actions runner only.
# Guardrails: binds ttyd and gate to 127.0.0.1, tunnels only to the gate,
# never prints tickets, cookies, or tokens.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="${RUN_DIR:-$ROOT/spike/.run}"
mkdir -p "$RUN_DIR"
chmod 700 "$RUN_DIR"

TICKET_FILE="$RUN_DIR/ticket"
TTYD_HOST="${TTYD_HOST:-127.0.0.1}"
GATE_HOST="${GATE_HOST:-127.0.0.1}"
TTYD_PORT="${TTYD_PORT:-17681}"
GATE_PORT="${GATE_PORT:-18080}"
TTYD_URL="http://${TTYD_HOST}:${TTYD_PORT}"
GATE_URL="http://${GATE_HOST}:${GATE_PORT}"

TTYD_PID=""
GATE_PID=""
CF_PID=""

cleanup() {
  set +e
  for pid in "$CF_PID" "$GATE_PID" "$TTYD_PID"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null
      wait "$pid" 2>/dev/null
    fi
  done
  # Ticket must never be uploaded as an artifact.
  rm -f "$TICKET_FILE"
}
trap cleanup EXIT

now_ms() { date +%s%3N; }

wait_for_status() {
  local url="$1" want="$2" timeout_s="${3:-20}" label="$4" pid="${5:-}"
  local deadline=$(( $(date +%s) + timeout_s ))
  local code=""
  while [ "$(date +%s)" -le "$deadline" ]; do
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
      echo "[spike] ${label} process exited before becoming ready" >&2
      return 1
    fi
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 "$url" 2>/dev/null || true)"
    if [ "$code" = "$want" ]; then
      if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
        echo "[spike] ${label} port answered but our process exited (port conflict?)" >&2
        return 1
      fi
      echo "[spike] ${label} ready (HTTP ${code})"
      return 0
    fi
    sleep 0.2
  done
  echo "[spike] ${label} did not reach HTTP ${want} (last=${code:-none})" >&2
  return 1
}

echo "[spike] node $(node --version); ttyd $(ttyd --version 2>&1 | head -n1); $(cloudflared --version 2>&1)"

# 1. Ephemeral one-time ticket (value never printed).
node "$ROOT/spike/gate/mkticket.mjs" "$TICKET_FILE"

# 2. Loopback ttyd.
ttyd -i "$TTYD_HOST" -p "$TTYD_PORT" -W bash -lc \
  'printf "QuickOS Phase 0 spike terminal\n"; exec bash' \
  > "$RUN_DIR/ttyd.log" 2>&1 &
TTYD_PID=$!
wait_for_status "${TTYD_URL}/" 200 20 "ttyd" "$TTYD_PID"

# 3. Origin auth gate in front of ttyd.
GATE_HOST="$GATE_HOST" GATE_PORT="$GATE_PORT" \
GATE_UPSTREAM="$TTYD_URL" GATE_TICKET_FILE="$TICKET_FILE" \
  node "$ROOT/spike/gate/gate.mjs" > "$RUN_DIR/gate.log" 2>&1 &
GATE_PID=$!
wait_for_status "${GATE_URL}/" 401 20 "gate" "$GATE_PID"

# 4. Quick Tunnel pointing at the gate, never at ttyd.
extract_tunnel_url() {
  grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$RUN_DIR/cloudflared.log" | head -n1 || true
}

start_tunnel() {
  local label="$1"
  : > "$RUN_DIR/cloudflared.log"
  local start_ms
  start_ms="$(now_ms)"
  cloudflared tunnel --no-autoupdate --url "$GATE_URL" \
    > "$RUN_DIR/cloudflared.log" 2>&1 &
  CF_PID=$!

  local url=""
  local deadline=$(( $(date +%s) + 60 ))
  while [ "$(date +%s)" -le "$deadline" ]; do
    url="$(extract_tunnel_url)"
    if [ -n "$url" ]; then break; fi
    if ! kill -0 "$CF_PID" 2>/dev/null; then
      echo "[spike] cloudflared exited before publishing a URL" >&2
      cat "$RUN_DIR/cloudflared.log" >&2
      return 1
    fi
    sleep 0.25
  done
  if [ -z "$url" ]; then
    echo "[spike] timed out waiting for cloudflared URL" >&2
    cat "$RUN_DIR/cloudflared.log" >&2
    return 1
  fi
  local url_ms=$(( $(now_ms) - start_ms ))
  echo "[spike] ${label} URL published in ${url_ms}ms"

  # Wait until the public URL actually reaches the gate (expect 401, not 530).
  local ready_start
  ready_start="$(now_ms)"
  local ready_deadline=$(( $(date +%s) + 60 ))
  local code=""
  while [ "$(date +%s)" -le "$ready_deadline" ]; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "${url}/" 2>/dev/null || true)"
    if [ "$code" = "401" ]; then break; fi
    sleep 0.3
  done
  local ready_ms=$(( $(now_ms) - start_ms ))
  if [ "$code" != "401" ]; then
    echo "[spike] tunnel ${label} never reached gate with 401 (last=${code:-none})" >&2
    return 1
  fi
  echo "[spike] ${label} reachable at gate in ${ready_ms}ms"
  TUNNEL_URL="$url"
  TUNNEL_URL_MS="$url_ms"
  TUNNEL_READY_MS="$ready_ms"
  echo "$url" > "$RUN_DIR/tunnel-url.txt"
}

TUNNEL_URL=""
TUNNEL_URL_MS=0
TUNNEL_READY_MS=0
start_tunnel "tunnel-1"
FIRST_TUNNEL_URL="$TUNNEL_URL"
FIRST_URL_MS="$TUNNEL_URL_MS"
FIRST_READY_MS="$TUNNEL_READY_MS"

# 5. Gate + tunnel self-tests (one-time ticket consumed through the tunnel).
GATE_URL="$GATE_URL" TUNNEL_URL="$TUNNEL_URL" \
GATE_TICKET_FILE="$TICKET_FILE" RESULTS_FILE="$RUN_DIR/selftest.json" \
  node "$ROOT/spike/gate/selftest.mjs" | tee "$RUN_DIR/selftest.log"

# 6. Self-chain overlap dry-run (local simulation).
node "$ROOT/spike/chain/handoff.mjs" "$RUN_DIR/handoff.json" \
  | tee "$RUN_DIR/handoff.log"

# 7. Restart tunnel to prove the random URL changes on restart and measure boot.
kill "$CF_PID" 2>/dev/null || true
wait "$CF_PID" 2>/dev/null || true
CF_PID=""
start_tunnel "tunnel-2"
SECOND_TUNNEL_URL="$TUNNEL_URL"
SECOND_URL_MS="$TUNNEL_URL_MS"
SECOND_READY_MS="$TUNNEL_READY_MS"

RANDOM_URL_CHANGED="false"
if [ -n "$FIRST_TUNNEL_URL" ] && [ -n "$SECOND_TUNNEL_URL" ] && [ "$FIRST_TUNNEL_URL" != "$SECOND_TUNNEL_URL" ]; then
  RANDOM_URL_CHANGED="true"
fi
echo "[spike] random URL changed on restart: ${RANDOM_URL_CHANGED}"

# 8. Summary (no secrets; URL itself is ephemeral and not a credential).
RUN_DIR="$RUN_DIR" TUNNEL_URL="$FIRST_TUNNEL_URL" FIRST_URL_MS="$FIRST_URL_MS" FIRST_READY_MS="$FIRST_READY_MS" \
SECOND_URL_MS="$SECOND_URL_MS" SECOND_READY_MS="$SECOND_READY_MS" \
RANDOM_URL_CHANGED="$RANDOM_URL_CHANGED" \
node -e '
const fs = require("node:fs");
const runDir = process.env.RUN_DIR;
const summary = {
  generatedAt: new Date().toISOString(),
  tunnel1: { urlMs: Number(process.env.FIRST_URL_MS), readyMs: Number(process.env.FIRST_READY_MS), url: process.env.TUNNEL_URL },
  tunnel2: { urlMs: Number(process.env.SECOND_URL_MS), readyMs: Number(process.env.SECOND_READY_MS) },
  randomUrlChangedOnRestart: process.env.RANDOM_URL_CHANGED === "true",
  selftest: JSON.parse(fs.readFileSync(runDir + "/selftest.json", "utf8")),
  handoff: JSON.parse(fs.readFileSync(runDir + "/handoff.json", "utf8"))
};
fs.writeFileSync(runDir + "/summary.json", JSON.stringify(summary, null, 2) + "\n");
console.log("[spike] summary written");
'

echo "[spike] done"
