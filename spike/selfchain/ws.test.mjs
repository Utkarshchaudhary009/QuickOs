import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  acceptKey,
  encodeFrame,
  FrameParser,
  latencySummary,
  OP_PING,
  OP_TEXT,
} from './ws.mjs';

function roundTrip(opcode, payload, mask) {
  const frame = encodeFrame(opcode, payload, { mask });
  const frames = [];
  const parser = new FrameParser((op, data) => frames.push({ op, data }));
  for (const byte of frame) parser.push(Buffer.from([byte]));
  return frames;
}

test('acceptKey matches RFC 6455 example', () => {
  assert.equal(acceptKey('dGhlIHNhbXBsZSBub25jZQ=='), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
});

test('unmasked frame round-trips byte-by-byte', () => {
  const frames = roundTrip(OP_TEXT, Buffer.from('hello'), false);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].op, OP_TEXT);
  assert.equal(frames[0].data.toString(), 'hello');
});

test('masked frame round-trips and masks wire bytes', () => {
  const payload = Buffer.from('masked payload 123');
  const frame = encodeFrame(OP_TEXT, payload, { mask: true });
  assert.equal(frame[1] & 0x80, 0x80);
  assert.notDeepEqual(frame.subarray(6, 6 + payload.length), payload);
  const frames = roundTrip(OP_TEXT, payload, true);
  assert.equal(frames[0].data.toString(), payload.toString());
});

test('medium and large frames use extended length encodings', () => {
  const medium = crypto.randomBytes(300);
  const large = crypto.randomBytes(70000);
  const f1 = roundTrip(OP_PING, medium, true);
  assert.equal(f1.length, 1);
  assert.deepEqual(f1[0].data, medium);
  const f2 = roundTrip(OP_PING, large, false);
  assert.equal(f2.length, 1);
  assert.equal(f2[0].data.length, large.length);
  assert.deepEqual(f2[0].data, large);
});

test('multiple frames in one chunk are parsed', () => {
  const frames = [];
  const parser = new FrameParser((op, data) => frames.push([op, data.toString()]));
  const combined = Buffer.concat([
    encodeFrame(OP_TEXT, Buffer.from('one'), { mask: true }),
    encodeFrame(OP_TEXT, Buffer.from('two'), { mask: false }),
  ]);
  parser.push(combined.subarray(0, 3));
  parser.push(combined.subarray(3));
  assert.deepEqual(frames, [
    [OP_TEXT, 'one'],
    [OP_TEXT, 'two'],
  ]);
});

test('latencySummary handles empty and percentile inputs', () => {
  assert.deepEqual(latencySummary([]), { count: 0, p50: null, p95: null, max: null });
  const s = latencySummary([10, 30, 20, 40, 50]);
  assert.equal(s.count, 5);
  assert.equal(s.p50, 30);
  assert.equal(s.p95, 50);
  assert.equal(s.max, 50);
});
