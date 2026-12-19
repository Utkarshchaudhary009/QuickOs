#!/usr/bin/env bash
# Start a gated loopback service + Quick Tunnel for one self-chain generation,
# publish non-secret live state, run the authenticated lifecycle/soak, and hold
# until the requested duration has elapsed. Binds only loopback; tunnels only
# to the gate; never prints tickets, cookies, or tokens.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RUN_DIR="${RUN_DIR:-$ROOT/spike/.run}"
mkdir -p "$RUN_DIR"
chmod 700 "$RUN_DIR"

GENERATION="${GENERATION:-1}"
HOLD_SECONDS="${HOLD_SECONDS:-180}"
SOAK="${SOAK:-false}"
UPSTREAM_PORT="${UPSTREAM_PORT:-17682}"
GATE_PORT="${GATE_PORT:-18081}"
TICKET_FILE="$RUN_DIR/ticket"

UPSTREAM_URL="http://127.0.0.1:${UPSTREAM_PORT}"
GATE_URL="http://127.0.0.1:${GATE_PORT}"

UP_PID=""
GATE_PID=""
CF_PID=""

cleanup() {
  set +e
  for pid in "$CF_PID" "$GATE_PID" "$UP_PID"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null
      wait "$pid" 2>/dev/null
    fi
  done
  rm -f "$TICKET_FILE"
}
trap cleanup EXIT

now_ms() { date +%s%3N; }
iso_now() { date -u +%Y-%m-%dT%H:%M:%S.%3NZ; }

publish_phase() {
  local phase="$1" extra="${2:-}"
  if [ -n "$extra" ]; then
    node "$ROOT/spike/selfchain/state.mjs" "$phase" "$extra"
  else
    node "$ROOT/spike/selfchain/state.mjs" "$phase"
  fi
}

wait_for_status() {
  local url="$1" want="$2" timeout_s="${3:-20}" label="$4" pid="${5:-}"
  local deadline=$(( $(date +%s) + timeout_s ))
  local code=""
  while [ "$(date +%s)" -le "$deadline" ]; do
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
      echo "[selfchain] ${label} process exited before becoming ready" >&2
      return 1
    fi
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 "$url" 2>/dev/null || true)"
    if [ "$code" = "$want" ]; then
      if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
        echo "[selfchain] ${label} port answered but our process exited" >&2
        return 1
      fi
      echo "[selfchain] ${label} ready (HTTP ${code})"
      return 0
    fi
    sleep 0.2
  done
  echo "[selfchain] ${label} did not reach HTTP ${want} (last=${code:-none})" >&2
  return 1
}

extract_tunnel_url() {
  grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$RUN_DIR/cloudflared.log" | head -n1 || true
}

STARTED_AT="$(iso_now)"
START_MS="$(now_ms)"
echo "[selfchain] gen=${GENERATION} hold=${HOLD_SECONDS}s soak=${SOAK} started=${STARTED_AT}"

jq -n \
  --arg startedAt "$STARTED_AT" \
  --argjson holdSeconds "$HOLD_SECONDS" \
  --argjson soak "$([ "$SOAK" = "true" ] && echo true || echo false)" \
  '{startedAt:$startedAt, holdSeconds:$holdSeconds, soak:$soak}' \
  > "$RUN_DIR/state-start.json"
publish_phase start "$RUN_DIR/state-start.json"

# 1. Ephemeral one-time ticket (value never printed or written to state).
node "$ROOT/spike/gate/mkticket.mjs" "$TICKET_FILE"

# 2. Minimal loopback upstream (HTTP + WS echo).
GENERATION="$GENERATION" UPSTREAM_PORT="$UPSTREAM_PORT" \
  node "$ROOT/spike/selfchain/serve.mjs" > "$RUN_DIR/upstream.log" 2>&1 &
UP_PID=$!
wait_for_status "${UPSTREAM_URL}/health" 200 20 "upstream" "$UP_PID"

# 3. Origin auth gate in front of the upstream.
GATE_PORT="$GATE_PORT" GATE_UPSTREAM="$UPSTREAM_URL" \
GATE_TICKET_FILE="$TICKET_FILE" GATE_GENERATION="$GENERATION" \
  node "$ROOT/spike/gate/gate.mjs" > "$RUN_DIR/gate.log" 2>&1 &
GATE_PID=$!
wait_for_status "${GATE_URL}/" 401 20 "gate" "$GATE_PID"
wait_for_status "${GATE_URL}/healthz" 200 20 "gate-healthz" "$GATE_PID"

# 4. Quick Tunnel pointing at the gate, never at the upstream.
CF_START_MS="$(now_ms)"
: > "$RUN_DIR/cloudflared.log"
cloudflared tunnel --no-autoupdate --url "$GATE_URL" > "$RUN_DIR/cloudflared.log" 2>&1 &
CF_PID=$!

TUNNEL_URL=""
URL_DEADLINE=$(( $(date +%s) + 60 ))
while [ "$(date +%s)" -le "$URL_DEADLINE" ]; do
  TUNNEL_URL="$(extract_tunnel_url)"
  if [ -n "$TUNNEL_URL" ]; then break; fi
  if ! kill -0 "$CF_PID" 2>/dev/null; then
    echo "[selfchain] cloudflared exited before publishing a URL" >&2
    cat "$RUN_DIR/cloudflared.log" >&2
    exit 1
  fi
  sleep 0.25
done
if [ -z "$TUNNEL_URL" ]; then
  echo "[selfchain] timed out waiting for cloudflared URL" >&2
  cat "$RUN_DIR/cloudflared.log" >&2
  exit 1
fi
TUNNEL_URL_MS=$(( $(now_ms) - CF_START_MS ))
echo "[selfchain] tunnel URL published in ${TUNNEL_URL_MS}ms"

READY_START_MS="$(now_ms)"
CODE=""
READY_DEADLINE=$(( $(date +%s) + 60 ))
while [ "$(date +%s)" -le "$READY_DEADLINE" ]; do
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "${TUNNEL_URL}/" 2>/dev/null || true)"
  if [ "$CODE" = "401" ]; then break; fi
  sleep 0.3
done
TUNNEL_READY_MS=$(( $(now_ms) - CF_START_MS ))
if [ "$CODE" != "401" ]; then
  echo "[selfchain] tunnel never reached gate with 401 (last=${CODE:-none})" >&2
  exit 1
fi
echo "[selfchain] tunnel reached gate with 401 in ${TUNNEL_READY_MS}ms"
echo "$TUNNEL_URL" > "$RUN_DIR/tunnel-url.txt"

jq -n \
  --arg url "$TUNNEL_URL" \
  --arg startedAt "$STARTED_AT" \
  --argjson holdSeconds "$HOLD_SECONDS" \
  --argjson tunnelUrlMs "$TUNNEL_URL_MS" \
  --argjson tunnelReadyMs "$TUNNEL_READY_MS" \
  --argjson soak "$([ "$SOAK" = "true" ] && echo true || echo false)" \
  '{url:$url, startedAt:$startedAt, holdSeconds:$holdSeconds, soak:$soak, tunnelUrlMs:$tunnelUrlMs, tunnelReadyMs:$tunnelReadyMs}' \
  > "$RUN_DIR/state-tunnel.json"
publish_phase tunnel "$RUN_DIR/state-tunnel.json"

# 5. Authenticated lifecycle: redeem ticket, verify gate, publish healthy,
#    optional soak, hold + periodic probes, publish done.
STARTED_AT="$STARTED_AT" \
TUNNEL_URL="$TUNNEL_URL" \
GATE_URL="$GATE_URL" \
GATE_TICKET_FILE="$TICKET_FILE" \
GENERATION="$GENERATION" \
HOLD_SECONDS="$HOLD_SECONDS" \
SOAK="$SOAK" \
TUNNEL_URL_MS="$TUNNEL_URL_MS" \
TUNNEL_READY_MS="$TUNNEL_READY_MS" \
RESULTS_FILE="$RUN_DIR/selfchain-results.json" \
  node "$ROOT/spike/selfchain/lifecycle.mjs" | tee "$RUN_DIR/lifecycle.log"

echo "[selfchain] gen=${GENERATION} complete"
