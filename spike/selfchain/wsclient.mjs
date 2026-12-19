// Minimal WebSocket client used by the spike probe/soak. Supports a custom
// Cookie header (needed for the origin gate) and reports the handshake status.
// Client frames are always masked, as required by RFC 6455.

import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import { acceptKey, encodeFrame, FrameParser, OP_CLOSE, OP_PING, OP_PONG, OP_TEXT } from './ws.mjs';

export function connectWs({
  host,
  port,
  path = '/ws',
  cookie = null,
  servername = null,
  secure = false,
  headers = {},
  timeoutMs = 15000,
}) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const lines = [
      `GET ${path} HTTP/1.1`,
      `Host: ${host}`,
      'Connection: Upgrade',
      'Upgrade: websocket',
      'Sec-WebSocket-Version: 13',
      `Sec-WebSocket-Key: ${key}`,
    ];
    if (cookie) lines.push(`Cookie: ${cookie}`);
    for (const [name, value] of Object.entries(headers)) {
      lines.push(`${name}: ${value}`);
    }
    const request = lines.join('\r\n') + '\r\n\r\n';

    let settled = false;
    let socket;
    let buffer = Buffer.alloc(0);
    let opened = false;
    const handlers = { message: null, pong: null, ping: null, close: null };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket?.destroy();
      } catch {
        // ignore
      }
      reject(err);
    };

    const timer = setTimeout(() => fail(new Error('websocket handshake timeout')), timeoutMs);

    const send = (opcode, payload) => {
      if (!socket || !socket.writable) return false;
      socket.write(encodeFrame(opcode, payload, { mask: true }));
      return true;
    };

    const parser = new FrameParser((opcode, payload) => {
      if (opcode === OP_TEXT) handlers.message?.(payload.toString('utf8'));
      else if (opcode === OP_PONG) handlers.pong?.(payload.toString('utf8'));
      else if (opcode === OP_PING) {
        send(OP_PONG, payload);
        handlers.ping?.(payload.toString('utf8'));
      } else if (opcode === OP_CLOSE) {
        send(OP_CLOSE, payload);
        socket.end();
      }
    });

    const onConnect = () => socket.write(request);

    socket = secure
      ? tls.connect({ host, port: port || 443, servername: servername || host }, onConnect)
      : net.connect({ host, port: port || 80 }, onConnect);

    socket.on('data', (chunk) => {
      if (!opened) {
        buffer = Buffer.concat([buffer, chunk]);
        const idx = buffer.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const head = buffer.subarray(0, idx).toString('utf8');
        const rest = buffer.subarray(idx + 4);
        const statusMatch = /^HTTP\/\d\.\d\s+(\d{3})/.exec(head);
        const status = statusMatch ? Number(statusMatch[1]) : 0;
        if (status !== 101) {
          fail(Object.assign(new Error(`websocket upgrade rejected (status=${status})`), { status }));
          return;
        }
        const got = /sec-websocket-accept:\s*(\S+)/i.exec(head)?.[1];
        if (got !== acceptKey(key)) {
          fail(new Error('websocket accept key mismatch'));
          return;
        }
        opened = true;
        settled = true;
        clearTimeout(timer);
        resolve({
          sendText: (text) => send(OP_TEXT, Buffer.from(String(text))),
          sendPing: (text = '') => send(OP_PING, Buffer.from(String(text))),
          close: () => {
            send(OP_CLOSE, Buffer.alloc(0));
            socket.end();
          },
          setHandlers: (next) => Object.assign(handlers, next),
        });
        if (rest.length > 0) parser.push(rest);
        return;
      }
      parser.push(chunk);
    });

    socket.on('error', (err) => {
      if (!opened) fail(err);
    });
    socket.on('close', () => {
      if (opened) handlers.close?.();
      else fail(new Error('websocket closed before handshake'));
    });
  });
}
