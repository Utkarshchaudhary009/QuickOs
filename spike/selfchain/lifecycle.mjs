#!/usr/bin/env node
// Self-chain generation lifecycle:
//   1. redeem the one-time ticket through the public Quick Tunnel
//   2. verify the gate rejects unauthenticated HTTP/WS and allows authenticated
//      HTTP/WS through loopback and the tunnel
//   3. publish `healthy` state to the spike-state branch (no secrets)
//   4. optionally run a bounded WSS persistence + sustained load soak
//   5. hold the generation alive, serving periodic authenticated probes
//   6. publish `done` state with timings and probe/soak summaries
//
// The session cookie never leaves this process (never logged or written).

import fs from 'node:fs';
import { connectWs } from './wsclient.mjs';
import { latencySummary } from './ws.mjs';
import { publishState } from './state.mjs';

const TUNNEL_URL = (process.env.TUNNEL_URL || '').replace(/\/$/, '');
const GATE_URL = (process.env.GATE_URL || '').replace(/\/$/, '');
const TICKET_FILE = process.env.GATE_TICKET_FILE || '';
const GENERATION = Number(process.env.GENERATION || 0);
const HOLD_SECONDS = Number(process.env.HOLD_SECONDS || 0);
const SOAK = process.env.SOAK === 'true' || process.env.SOAK === '1';
const RESULTS_FILE = process.env.RESULTS_FILE || '';
const SHOULD_PUBLISH = process.env.STATE_PUBLISH !== 'false';

const WSS_MS = Number(process.env.SOAK_WSS_MS || 60000);
const LOAD_MS = Number(process.env.SOAK_LOAD_MS || 35000);
const LOAD_CLIENTS = Number(process.env.SOAK_CLIENTS || 3);
const LOAD_INTERVAL_MS = Number(process.env.SOAK_INTERVAL_MS || 500);
const WSS_PING_MS = Number(process.env.SOAK_WSS_PING_MS || 2000);
const HOLD_PROBE_MS = Number(process.env.HOLD_PROBE_MS || 5000);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fail(message) {
  console.error(`[lifecycle] ${message}`);
  process.exitCode = 1;
}

function cookieFromSetCookie(setCookie) {
  if (!setCookie) return null;
  const first = setCookie.split(';')[0];
  const idx = first.indexOf('=');
  if (idx === -1) return null;
  const name = first.slice(0, idx);
  const value = first.slice(idx + 1);
  return value ? `${name}=${value}` : null;
}

async function httpStatus(url, { cookie = null, timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: cookie ? { cookie } : {},
      redirect: 'manual',
      signal: ctrl.signal,
    });
    const body = await res.text();
    return {
      status: res.status,
      location: res.headers.get('location'),
      setCookie: res.headers.get('set-cookie'),
      body,
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

function wsTarget(urlString) {
  const u = new URL(urlString);
  const secure = u.protocol === 'https:';
  return {
    host: u.hostname,
    port: secure ? 443 : Number(u.port || 80),
    secure,
  };
}

async function wsAttempt({ host, port, path, cookie, secure, timeoutMs = 15000 }) {
  try {
    const ws = await connectWs({ host, port, path, cookie, servername: host, secure, timeoutMs });
    return { ws };
  } catch (err) {
    return { status: err.status ?? null, error: String(err.message || err) };
  }
}

async function runAuthChecks(cookie) {
  const gate = new URL(GATE_URL);
  const tunnelWs = wsTarget(TUNNEL_URL);
  const checks = [];
  const record = (name, pass, detail) => {
    checks.push({ name, pass: Boolean(pass), detail });
    console.log(`[lifecycle] ${pass ? 'PASS' : 'FAIL'} ${name} :: ${detail}`);
  };

  // Unauthenticated HTTP is rejected on loopback and through the tunnel.
  let r = await httpStatus(`${GATE_URL}/`);
  record('http_unauth_local_401', r.status === 401, `status=${r.status} ms=${r.ms}`);

  r = await httpStatus(`${TUNNEL_URL}/`);
  record('http_unauth_tunnel_401', r.status === 401, `status=${r.status} ms=${r.ms}`);

  // Public non-sensitive liveness endpoint on the gate (no upstream access).
  r = await httpStatus(`${TUNNEL_URL}/healthz`);
  let healthGeneration = null;
  try {
    healthGeneration = JSON.parse(r.body).generation;
  } catch {
    healthGeneration = null;
  }
  record(
    'http_tunnel_healthz_generation',
    r.status === 200 && healthGeneration === GENERATION,
    `status=${r.status} generation=${healthGeneration} ms=${r.ms}`,
  );

  // Unauthenticated WebSocket upgrades are rejected.
  let u = await wsAttempt({
    host: gate.hostname,
    port: Number(gate.port || 80),
    path: '/ws',
    secure: false,
  });
  record('ws_unauth_local_401', u.status === 401, `status=${u.status ?? u.error}`);

  u = await wsAttempt({
    host: tunnelWs.host,
    port: tunnelWs.port,
    path: '/ws',
    secure: tunnelWs.secure,
  });
  record('ws_unauth_tunnel_401', u.status === 401, `status=${u.status ?? u.error}`);

  // Authenticated HTTP works on loopback and through the tunnel.
  r = await httpStatus(`${GATE_URL}/`, { cookie });
  record(
    'http_auth_local_200',
    r.status === 200 && r.body.includes(`generation=${GENERATION}`),
    `status=${r.status} ms=${r.ms} bytes=${r.body.length}`,
  );

  r = await httpStatus(`${TUNNEL_URL}/`, { cookie });
  record(
    'http_auth_tunnel_200',
    r.status === 200 && r.body.includes(`generation=${GENERATION}`),
    `status=${r.status} ms=${r.ms} bytes=${r.body.length}`,
  );

  // Authenticated WebSocket works through the tunnel and echoes a frame.
  const echo = await wsEchoProbe({ host: tunnelWs.host, port: tunnelWs.port, cookie, secure: tunnelWs.secure });
  record(
    'ws_auth_tunnel_echo',
    echo.ok,
    `status=${echo.status ?? 'n/a'} echo_ms=${echo.echoMs ?? 'n/a'} error=${echo.error ?? 'none'}`,
  );

  return checks;
}

function wsEchoProbe({ host, port, cookie, secure }) {
  return new Promise((resolve) => {
    const started = Date.now();
    let timer;
    const done = (result) => {
      clearTimeout(timer);
      resolve(result);
    };
    timer = setTimeout(() => done({ ok: false, error: 'echo timeout' }), 15000);
    connectWs({ host, port, path: '/ws', cookie, servername: host, secure, timeoutMs: 15000 })
      .then((ws) => {
        const token = `probe-${GENERATION}-${Date.now()}`;
        let msgTimer;
        ws.setHandlers({
          message: (text) => {
            clearTimeout(msgTimer);
            const ok = text === token;
            ws.close();
            done({ ok, status: 101, echoMs: Date.now() - started, error: ok ? null : 'echo mismatch' });
          },
          close: () => done({ ok: false, status: 101, error: 'closed before echo' }),
        });
        msgTimer = setTimeout(() => {
          ws.close();
          done({ ok: false, status: 101, error: 'echo timeout' });
        }, 10000);
        ws.sendText(token);
      })
      .catch((err) => done({ ok: false, status: err.status ?? null, error: String(err.message || err) }));
  });
}

async function runWssSoak({ tunnelUrl, cookie, durationMs }) {
  const target = wsTarget(tunnelUrl);
  const deadline = Date.now() + durationMs;
  const rtts = [];
  const state = {
    requestedMs: durationMs,
    connectedAt: null,
    durationMs: 0,
    sent: 0,
    received: 0,
    serverPings: 0,
    drops: 0,
    reconnects: 0,
    errors: 0,
    errorSamples: [],
    rttMs: null,
  };
  const firstConnect = Date.now();

  const session = async () => {
    const ws = await connectWs({
      host: target.host,
      port: target.port,
      path: '/ws',
      cookie,
      servername: target.host,
      secure: target.secure,
      timeoutMs: 20000,
    });
    if (state.connectedAt === null) state.connectedAt = new Date().toISOString();
    let closed = false;
    ws.setHandlers({
      message: (text) => {
        state.received += 1;
        try {
          const msg = JSON.parse(text);
          if (typeof msg.t === 'number') rtts.push(Date.now() - msg.t);
        } catch {
          // ignore non-JSON
        }
      },
      ping: () => {
        state.serverPings += 1;
      },
      close: () => {
        closed = true;
      },
    });

    while (!closed && Date.now() < deadline) {
      const seq = state.sent;
      const ok = ws.sendText(JSON.stringify({ seq, t: Date.now() }));
      if (ok) state.sent += 1;
      await sleep(Math.min(WSS_PING_MS, Math.max(0, deadline - Date.now())));
    }
    try {
      ws.close();
    } catch {
      // ignore
    }
    return closed;
  };

  while (Date.now() < deadline) {
    try {
      const droppedEarly = await session();
      if (droppedEarly && Date.now() < deadline) {
        state.drops += 1;
        if (state.reconnects >= 3) {
          state.errorSamples.push('gave up after 3 reconnects');
          break;
        }
        state.reconnects += 1;
        await sleep(500);
      } else {
        break;
      }
    } catch (err) {
      state.errors += 1;
      if (state.errorSamples.length < 5) state.errorSamples.push(String(err.message || err));
      if (state.reconnects >= 3 || Date.now() >= deadline) break;
      state.reconnects += 1;
      await sleep(1000);
    }
  }
  state.durationMs = Date.now() - firstConnect;
  state.rttMs = latencySummary(rtts);
  return state;
}

async function runLoadSoak({ tunnelUrl, cookie, durationMs, clients, intervalMs }) {
  const deadline = Date.now() + durationMs;
  const perClient = await Promise.all(
    Array.from({ length: clients }, async () => {
      let ok = 0;
      let errors = 0;
      const statuses = {};
      const latencies = [];
      while (Date.now() < deadline) {
        const started = Date.now();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        try {
          const res = await fetch(`${tunnelUrl}/`, {
            headers: { cookie },
            redirect: 'manual',
            signal: ctrl.signal,
          });
          await res.text();
          clearTimeout(timer);
          statuses[res.status] = (statuses[res.status] || 0) + 1;
          if (res.status === 200) ok += 1;
          else errors += 1;
          latencies.push(Date.now() - started);
        } catch {
          clearTimeout(timer);
          errors += 1;
        }
        const wait = Math.max(0, intervalMs - (Date.now() - started));
        if (wait > 0) await sleep(wait);
      }
      return { ok, errors, statuses, latencies };
    }),
  );

  const allLatencies = [];
  const statuses = {};
  let ok = 0;
  let errors = 0;
  for (const c of perClient) {
    ok += c.ok;
    errors += c.errors;
    allLatencies.push(...c.latencies);
    for (const [code, count] of Object.entries(c.statuses)) {
      statuses[code] = (statuses[code] || 0) + count;
    }
  }
  return {
    requestedMs: durationMs,
    clients,
    intervalMs,
    requests: ok + errors,
    ok,
    errors,
    statuses,
    latencyMs: latencySummary(allLatencies),
  };
}

async function main() {
  if (!TUNNEL_URL || !GATE_URL || !TICKET_FILE || !GENERATION) {
    fail('TUNNEL_URL, GATE_URL, GATE_TICKET_FILE and GENERATION are required');
    return;
  }
  const ticket = fs.readFileSync(TICKET_FILE, 'utf8').trim();
  const startedAt = process.env.STARTED_AT || new Date().toISOString();
  const tunnelUrlMs = Number(process.env.TUNNEL_URL_MS || 0);
  const tunnelReadyMs = Number(process.env.TUNNEL_READY_MS || 0);

  // One-time ticket redeem through the public tunnel.
  console.log('[lifecycle] redeeming one-time ticket through tunnel');
  const redeem = await httpStatus(`${TUNNEL_URL}/?ticket=${encodeURIComponent(ticket)}`);
  const cookie = cookieFromSetCookie(redeem.setCookie);
  if ((redeem.status !== 303 && redeem.status !== 302) || !cookie) {
    fail(`ticket redeem failed: status=${redeem.status} cookie=${Boolean(cookie)}`);
    return;
  }
  console.log(`[lifecycle] ticket redeemed (status=${redeem.status} ms=${redeem.ms})`);

  const authChecks = await runAuthChecks(cookie);
  const authFailed = authChecks.filter((c) => !c.pass);
  const healthyAt = new Date().toISOString();
  const healthyMs = Date.parse(healthyAt) - Date.parse(startedAt);

  const timings = {
    startedAt,
    healthyAt,
    healthyMs: Number.isFinite(healthyMs) ? healthyMs : null,
    tunnelUrlMs,
    tunnelReadyMs,
    ticketRedeemMs: redeem.ms,
  };

  const healthyPayload = {
    url: TUNNEL_URL,
    holdSeconds: HOLD_SECONDS,
    soak: SOAK,
    timings,
    authChecks,
    authOk: authFailed.length === 0,
  };
  if (SHOULD_PUBLISH) {
    await publishState('healthy', healthyPayload);
  }

  // Optional bounded soak starts immediately after healthy is published.
  let soak = null;
  if (SOAK) {
    console.log(`[lifecycle] soak start: wss=${WSS_MS}ms load=${LOAD_MS}ms clients=${LOAD_CLIENTS}`);
    const [wss, load] = await Promise.all([
      runWssSoak({ tunnelUrl: TUNNEL_URL, cookie, durationMs: WSS_MS }),
      runLoadSoak({
        tunnelUrl: TUNNEL_URL,
        cookie,
        durationMs: LOAD_MS,
        clients: LOAD_CLIENTS,
        intervalMs: LOAD_INTERVAL_MS,
      }),
    ]);
    soak = { wss, load };
    console.log(
      `[lifecycle] soak done: wss received=${wss.received}/${wss.sent} drops=${wss.drops} reconnects=${wss.reconnects} p50=${wss.rttMs?.p50}ms p95=${wss.rttMs?.p95}ms | load ok=${load.ok}/${load.requests} errors=${load.errors} p50=${load.latencyMs?.p50}ms p95=${load.latencyMs?.p95}ms`,
    );
  }

  // Hold alive with periodic authenticated probes until the hold expires.
  const holdDeadline = Date.parse(healthyAt) + Math.max(0, HOLD_SECONDS) * 1000;
  const holdProbes = [];
  let lastProbeAt = healthyAt;
  while (Date.now() < holdDeadline - 250) {
    const wait = Math.min(HOLD_PROBE_MS, Math.max(0, holdDeadline - Date.now()));
    if (wait > 0) await sleep(wait);
    if (Date.now() > holdDeadline) break;
    try {
      const r = await httpStatus(`${TUNNEL_URL}/`, { cookie });
      const pass = r.status === 200 && r.body.includes(`generation=${GENERATION}`);
      holdProbes.push({ at: new Date().toISOString(), status: r.status, ms: r.ms, pass });
      if (pass) lastProbeAt = new Date().toISOString();
    } catch (err) {
      holdProbes.push({ at: new Date().toISOString(), status: 0, ms: null, pass: false, error: String(err.message || err) });
    }
  }

  const doneAt = new Date().toISOString();
  const holdStats = {
    requestedSeconds: HOLD_SECONDS,
    probes: holdProbes.length,
    passed: holdProbes.filter((p) => p.pass).length,
    failed: holdProbes.filter((p) => !p.pass).length,
    lastProbeAt,
    latencyMs: latencySummary(holdProbes.map((p) => p.ms)),
  };

  const results = {
    generation: GENERATION,
    timings,
    authChecks,
    authOk: authFailed.length === 0,
    soak,
    hold: { ...holdStats, doneAt, samples: holdProbes },
    endedAt: doneAt,
  };

  const donePayload = {
    url: TUNNEL_URL,
    endedAt: doneAt,
    timings,
    authOk: authFailed.length === 0,
    authChecks,
    soak: soak
      ? {
          wss: {
            durationMs: soak.wss.durationMs,
            sent: soak.wss.sent,
            received: soak.wss.received,
            serverPings: soak.wss.serverPings,
            drops: soak.wss.drops,
            reconnects: soak.wss.reconnects,
            errors: soak.wss.errors,
            rttMs: soak.wss.rttMs,
          },
          load: soak.load,
        }
      : null,
    hold: holdStats,
  };

  if (SHOULD_PUBLISH) {
    await publishState('done', donePayload);
  }
  if (RESULTS_FILE) {
    fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2) + '\n');
  }
  console.log(
    `[lifecycle] done gen=${GENERATION} authOk=${authFailed.length === 0} hold=${holdStats.passed}/${holdStats.probes} endedAt=${doneAt}`,
  );
  if (authFailed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  fail(`fatal: ${err.stack || err.message || err}`);
});
