#!/usr/bin/env node
// Origin auth gate for the QuickOS Phase 0 spike.
// Bind to loopback, put the tunnel in front of this, never in front of ttyd.
// One-time ticket -> HttpOnly session cookie. Both HTTP and WebSocket upgrades
// require a valid session. Never logs ticket or cookie values.

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { URL } from 'node:url';

const HOST = process.env.GATE_HOST || '127.0.0.1';
const PORT = Number(process.env.GATE_PORT || 8080);
const UPSTREAM = new URL(process.env.GATE_UPSTREAM || 'http://127.0.0.1:7681');
const TICKET_FILE = process.env.GATE_TICKET_FILE || '';
const SESSION_TTL_MS = Number(process.env.GATE_SESSION_TTL_MS || 60 * 60 * 1000);
const COOKIE_NAME = process.env.GATE_COOKIE_NAME || 'qos_session';
const SECURE_COOKIE = process.env.GATE_SECURE_COOKIE !== '0';
const MAX_SESSIONS = Number(process.env.GATE_MAX_SESSIONS || 64);
const GENERATION = Number(process.env.GATE_GENERATION || 0);

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function loadTicket() {
  const raw = process.env.GATE_TICKET
    ? process.env.GATE_TICKET
    : TICKET_FILE
      ? fs.readFileSync(TICKET_FILE, 'utf8')
      : '';
  const value = raw.trim();
  if (value.length < 16) {
    throw new Error('gate: missing or weak ticket (set GATE_TICKET_FILE or GATE_TICKET)');
  }
  return value;
}

const ticketDigest = sha256(loadTicket());
let ticketConsumed = false;

function matchesTicket(candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  return crypto.timingSafeEqual(sha256(candidate), ticketDigest);
}

const sessions = new Map();

function parseCookies(header) {
  const out = Object.create(null);
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = value;
  }
  return out;
}

function pruneSessions(now) {
  for (const [token, expiresAt] of sessions) {
    if (expiresAt <= now) sessions.delete(token);
  }
}

function isValidSession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function createSession() {
  const now = Date.now();
  pruneSessions(now);
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    sessions.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, now + SESSION_TTL_MS);
  return token;
}

function sessionCookie(token) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (SECURE_COOKIE) parts.push('Secure');
  return parts.join('; ');
}

function sendUnauthorized(res) {
  res.writeHead(401, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end('Unauthorized\n');
}

function sendBadGateway(res) {
  if (!res.headersSent) {
    res.writeHead(502, {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    });
  }
  res.end('Bad gateway\n');
}

function proxyHttp(req, res) {
  const headers = { ...req.headers, host: UPSTREAM.host };
  const upstreamReq = http.request(
    {
      hostname: UPSTREAM.hostname,
      port: Number(UPSTREAM.port || 80),
      method: req.method,
      path: req.url,
      headers,
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstreamReq.on('error', () => sendBadGateway(res));
  req.on('aborted', () => upstreamReq.destroy());
  req.pipe(upstreamReq);
}

function writeUpgradeRequest(upstream, req, head) {
  const lines = [`${req.method} ${req.url} HTTP/1.1`];
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    const key = req.rawHeaders[i];
    const value = req.rawHeaders[i + 1];
    if (key.toLowerCase() === 'host') lines.push(`Host: ${UPSTREAM.host}`);
    else lines.push(`${key}: ${value}`);
  }
  lines.push('', '');
  upstream.write(lines.join('\r\n'));
  if (head && head.length > 0) upstream.write(head);
}

function rejectUpgrade(socket) {
  socket.end(
    'HTTP/1.1 401 Unauthorized\r\n' +
      'Connection: close\r\n' +
      'Cache-Control: no-store\r\n' +
      'Content-Type: text/plain; charset=utf-8\r\n' +
      'Content-Length: 13\r\n' +
      '\r\n' +
      'Unauthorized\n',
  );
}

const server = http.createServer((req, res) => {
  const startedAt = Date.now();
  let pathname = '/';
  let ticketParam = null;
  try {
    const parsed = new URL(req.url || '/', 'http://gate.local');
    pathname = parsed.pathname;
    ticketParam = parsed.searchParams.get('ticket');
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad request\n');
    return;
  }

  res.on('finish', () => {
    console.log(
      `[gate] ${req.method} ${pathname} -> ${res.statusCode} (${Date.now() - startedAt}ms)`,
    );
  });

  // Non-sensitive liveness endpoint for external overlap probing. It reveals
  // only gate liveness/generation and never proxies to the upstream.
  if (pathname === '/healthz') {
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(
      JSON.stringify({ ok: true, service: 'gate', generation: GENERATION, ts: Date.now() }) + '\n',
    );
    return;
  }

  if (pathname === '/' && ticketParam !== null) {
    if (ticketConsumed || !matchesTicket(ticketParam)) {
      console.log('[gate] ticket redeem rejected');
      sendUnauthorized(res);
      return;
    }
    ticketConsumed = true;
    const token = createSession();
    console.log('[gate] ticket redeem accepted; session issued');
    res.writeHead(303, {
      location: '/',
      'set-cookie': sessionCookie(token),
      'cache-control': 'no-store',
    });
    res.end();
    return;
  }

  if (!isValidSession(req)) {
    sendUnauthorized(res);
    return;
  }

  proxyHttp(req, res);
});

server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy());

  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://gate.local').pathname;
  } catch {
    socket.destroy();
    return;
  }

  if (!isValidSession(req)) {
    console.log(`[gate] WS ${pathname} -> 401`);
    rejectUpgrade(socket);
    return;
  }

  const upstream = net.connect(
    Number(UPSTREAM.port || 80),
    UPSTREAM.hostname,
    () => {
      console.log(`[gate] WS ${pathname} -> proxying to upstream`);
      writeUpgradeRequest(upstream, req, head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    },
  );
  upstream.on('error', () => socket.destroy());
  upstream.on('close', () => socket.destroy());
  socket.on('close', () => upstream.destroy());
});

server.on('clientError', (_err, socket) => {
  if (socket.writable) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  } else {
    socket.destroy();
  }
});

server.listen(PORT, HOST, () => {
  console.log(
    `[gate] listening on http://${HOST}:${PORT} -> ${UPSTREAM.origin} (auth required)`,
  );
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
