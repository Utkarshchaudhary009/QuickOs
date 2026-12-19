#!/usr/bin/env node
// Ephemeral one-time ticket generator. Writes the value to a 0600 file and
// never prints it.

import fs from 'node:fs';
import crypto from 'node:crypto';

const outFile = process.argv[2] || process.env.GATE_TICKET_FILE;
if (!outFile) {
  console.error('usage: mkticket.mjs <output-file>');
  process.exit(2);
}

const ticket = crypto.randomBytes(32).toString('base64url');
fs.writeFileSync(outFile, ticket + '\n', { mode: 0o600 });
fs.chmodSync(outFile, 0o600);
console.log(`[ticket] ephemeral one-time ticket written to ${outFile}`);
