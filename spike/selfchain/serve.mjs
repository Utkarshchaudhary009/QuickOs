#!/usr/bin/env node
// Minimal loopback upstream for the self-chain spike.
// HTTP: /health returns generation JSON; / returns a small text page.
// WebSocket: echoes text frames and answers pings, so a long-lived WSS soak can
// measure persistence through the gate and Quick Tunnel without ttyd.
// Bind loopback only; the tunnel always points at the gate, never here.

import http from 'node:http';
import { acceptKey, encodeFrame, FrameParser, OP_CLOSE, OP_PING, OP_PONG, OP_TEXT } from './ws.mjs';

const HOST = process.env.UPSTREAM_HOST || '127.0.0.1';
const PORT = Number(process.env.UPSTREAM_PORT || 17682);
const GENERATION = Number(process.env.GENERATION || 0);

const server = http.createServer((req, res) => {
  const startedAt = Date.now();
  const pathname = (req.url || '/').split('?')[0];
  if (pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, service: 'upstream', generation: GENERATION, ts: Date.now() }) + '\n');
  } else {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end(`QuickOS self-chain upstream\ngeneration=${GENERATION}\n`);
  }
  res.on('finish', () => {
    console.log(`[upstream] ${req.method} ${pathname} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
  });
});

server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return;
  }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n` +
      '\r\n',
  );

  const parser = new FrameParser((opcode, payload) => {
    if (opcode === OP_TEXT) {
      socket.write(encodeFrame(OP_TEXT, payload));
    } else if (opcode === OP_PING) {
      socket.write(encodeFrame(OP_PONG, payload));
    } else if (opcode === OP_CLOSE) {
      socket.write(encodeFrame(OP_CLOSE, payload));
      socket.end();
    }
  });

  if (head && head.length > 0) parser.push(head);
  socket.on('data', (chunk) => {
    try {
      parser.push(chunk);
    } catch {
      socket.destroy();
    }
  });

  const heartbeat = setInterval(() => {
    if (socket.writable) socket.write(encodeFrame(OP_PING, Buffer.from('hb')));
  }, 5000);
  socket.on('close', () => clearInterval(heartbeat));
  socket.on('error', () => clearInterval(heartbeat));
  console.log(`[upstream] WS ${(req.url || '/').split('?')[0]} -> 101`);
});

server.listen(PORT, HOST, () => {
  console.log(`[upstream] listening on http://${HOST}:${PORT} generation=${GENERATION}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
