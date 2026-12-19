#!/usr/bin/env node
// Automated self-tests for the origin auth gate.
// Never prints ticket, cookie, or session values. Writes only pass/fail and
// timings to stdout / RESULTS_FILE.

import fs from 'node:fs';
import net from 'node:net';
import { URL } from 'node:url';

const GATE_URL = (process.env.GATE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TUNNEL_URL = process.env.TUNNEL_URL ? process.env.TUNNEL_URL.replace(/\/$/, '') : '';
const TICKET_FILE = process.env.GATE_TICKET_FILE || '';
const RESULTS_FILE = process.env.RESULTS_FILE || '';
const WS_PATH = process.env.WS_PATH || '/ws';

const gate = new URL(GATE_URL);
const tunnel = TUNNEL_URL ? new URL(TUNNEL_URL) : null;

function readTicket() {
  if (process.env.GATE_TICKET) return process.env.GATE_TICKET.trim();
  if (!TICKET_FILE) throw new Error('GATE_TICKET_FILE required');
  return fs.readFileSync(TICKET_FILE, 'utf8').trim();
}

const results = [];
const startedAt = Date.now();

function record(name, pass, detail) {
  results.push({ name, pass: Boolean(pass), detail });
  console.log(`[selftest] ${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
}

function cookieTokenFromSetCookie(setCookie) {
  if (!setCookie) return null;
  const first = setCookie.split(';')[0];
  const idx = first.indexOf('=');
  if (idx === -1) return null;
  return first.slice(idx + 1);
}

async function httpRequest(url, { method = 'GET', headers = {}, cookie = null } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  const started = Date.now();
  const res = await fetch(url, { method, headers: h, redirect: 'manual' });
  const body = await res.text();
  return {
    status: res.status,
    location: res.headers.get('location'),
    setCookie: res.headers.get('set-cookie'),
    bodyLength: body.length,
    ms: Date.now() - started,
  };
}

function rawUpgradeStatus({ hostname, port, path = WS_PATH, cookie = null, tls = false, timeoutMs = 10000 }) {
  return new Promise((resolve, reject) => {
    const key = Buffer.from(Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))).toString('base64');
    const lines = [
      `GET ${path} HTTP/1.1`,
      `Host: ${hostname}`,
      'Connection: Upgrade',
      'Upgrade: websocket',
      'Sec-WebSocket-Version: 13',
      `Sec-WebSocket-Key: ${key}`,
      'Sec-WebSocket-Protocol: tty',
      'Origin: https://quickos-spike.invalid',
    ];
    if (cookie) lines.push(`Cookie: ${cookie}`);
    const payload = lines.join('\r\n') + '\r\n\r\n';

    let settled = false;
    let socket;
    let buffer = '';
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('upgrade timeout')), timeoutMs);

    const onConnect = () => {
      socket.write(payload);
    };
    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      const idx = buffer.indexOf('\r\n');
      if (idx === -1) return;
      const statusLine = buffer.slice(0, idx);
      const match = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine);
      if (!match) {
        finish(reject, new Error(`unexpected upgrade response: ${statusLine.slice(0, 80)}`));
        return;
      }
      finish(resolve, { status: Number(match[1]), statusLine });
    };

    if (tls) {
      import('node:tls').then(({ default: tlsMod }) => {
        socket = tlsMod.connect({ host: hostname, port: port || 443, servername: hostname }, onConnect);
        socket.on('data', onData);
        socket.on('error', (err) => finish(reject, err));
      }).catch((err) => finish(reject, err));
    } else {
      socket = net.connect({ host: hostname, port: port || 80 }, onConnect);
      socket.on('data', onData);
      socket.on('error', (err) => finish(reject, err));
    }
  });
}

function parseCookieFromToken(token) {
  return `qos_session=${token}`;
}

async function main() {
  const ticket = readTicket();
  let sessionToken = null;

  // 1. Unauthenticated HTTP through the loopback gate.
  try {
    const r = await httpRequest(`${GATE_URL}/`);
    record('http_unauth_local_401', r.status === 401, `status=${r.status} ms=${r.ms}`);
  } catch (err) {
    record('http_unauth_local_401', false, String(err.message || err));
  }

  // 2. Unauthenticated WebSocket upgrade through the loopback gate.
  try {
    const r = await rawUpgradeStatus({ hostname: gate.hostname, port: Number(gate.port || 80) });
    record('ws_unauth_local_401', r.status === 401, `status=${r.status}`);
  } catch (err) {
    record('ws_unauth_local_401', false, String(err.message || err));
  }

  // 3. Unauthenticated HTTP through the public Quick Tunnel reaches the gate.
  if (tunnel) {
    try {
      const r = await httpRequest(`${TUNNEL_URL}/`);
      record('http_unauth_tunnel_401', r.status === 401, `status=${r.status} ms=${r.ms}`);
    } catch (err) {
      record('http_unauth_tunnel_401', false, String(err.message || err));
    }
  }

  // 4. Redeem one-time ticket (via tunnel when present, else loopback).
  const redeemBase = tunnel ? TUNNEL_URL : GATE_URL;
  try {
    const r = await httpRequest(`${redeemBase}/?ticket=${encodeURIComponent(ticket)}`);
    const token = cookieTokenFromSetCookie(r.setCookie);
    sessionToken = token;
    const ok = (r.status === 303 || r.status === 302) && r.location === '/' && Boolean(token);
    record('ticket_redeem_once', ok, `status=${r.status} location=${r.location} cookie_set=${Boolean(token)} ms=${r.ms}`);
  } catch (err) {
    record('ticket_redeem_once', false, String(err.message || err));
  }

  const cookie = sessionToken ? parseCookieFromToken(sessionToken) : '';

  // 5. Authenticated HTTP loopback.
  try {
    const r = await httpRequest(`${GATE_URL}/`, { cookie });
    record('http_auth_local_200', r.status === 200, `status=${r.status} ms=${r.ms} bytes=${r.bodyLength}`);
  } catch (err) {
    record('http_auth_local_200', false, String(err.message || err));
  }

  // 6. Authenticated WebSocket upgrade loopback.
  try {
    const r = await rawUpgradeStatus({ hostname: gate.hostname, port: Number(gate.port || 80), cookie });
    record('ws_auth_local_101', r.status === 101, `status=${r.status}`);
  } catch (err) {
    record('ws_auth_local_101', false, String(err.message || err));
  }

  // 6b. Reconnect with the same session cookie (session persistence).
  try {
    const r = await rawUpgradeStatus({ hostname: gate.hostname, port: Number(gate.port || 80), cookie });
    record('ws_auth_reconnect_101', r.status === 101, `status=${r.status}`);
  } catch (err) {
    record('ws_auth_reconnect_101', false, String(err.message || err));
  }

  // 7. Authenticated HTTP through the public tunnel.
  if (tunnel) {
    try {
      const r = await httpRequest(`${TUNNEL_URL}/`, { cookie });
      record('http_auth_tunnel_200', r.status === 200, `status=${r.status} ms=${r.ms} bytes=${r.bodyLength}`);
    } catch (err) {
      record('http_auth_tunnel_200', false, String(err.message || err));
    }

    // 8. Authenticated WSS through the public tunnel (informational but checked).
    try {
      const r = await rawUpgradeStatus({
        hostname: tunnel.hostname,
        port: 443,
        cookie,
        tls: true,
        timeoutMs: 15000,
      });
      record('ws_auth_tunnel_101', r.status === 101, `status=${r.status}`);
    } catch (err) {
      record('ws_auth_tunnel_101', false, String(err.message || err));
    }

    // 8b. Small concurrent load through the tunnel: 20 authenticated GETs.
    try {
      const count = 20;
      const started = Date.now();
      const settled = await Promise.allSettled(
        Array.from({ length: count }, () => httpRequest(`${TUNNEL_URL}/`, { cookie })),
      );
      const ok = settled.filter((s) => s.status === 'fulfilled' && s.value.status === 200).length;
      record(
        'http_auth_tunnel_load_20',
        ok >= count - 1,
        `ok=${ok}/${count} ms=${Date.now() - started}`,
      );
    } catch (err) {
      record('http_auth_tunnel_load_20', false, String(err.message || err));
    }
  }

  // 9. Replay of the consumed one-time ticket is rejected.
  try {
    const r = await httpRequest(`${redeemBase}/?ticket=${encodeURIComponent(ticket)}`);
    record('ticket_replay_401', r.status === 401, `status=${r.status}`);
  } catch (err) {
    record('ticket_replay_401', false, String(err.message || err));
  }

  // 10. Invalid session cookie is rejected.
  try {
    const r = await httpRequest(`${GATE_URL}/`, { cookie: 'qos_session=not-a-real-session' });
    record('cookie_invalid_401', r.status === 401, `status=${r.status}`);
  } catch (err) {
    record('cookie_invalid_401', false, String(err.message || err));
  }

  const failed = results.filter((r) => !r.pass);
  const summary = {
    passed: results.filter((r) => r.pass).length,
    failed: failed.length,
    total: results.length,
    durationMs: Date.now() - startedAt,
    results,
  };
  console.log(`[selftest] summary passed=${summary.passed} failed=${summary.failed} total=${summary.total}`);
  if (RESULTS_FILE) {
    fs.writeFileSync(RESULTS_FILE, JSON.stringify(summary, null, 2) + '\n');
  }
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`[selftest] fatal: ${err.message || err}`);
  process.exitCode = 1;
});
