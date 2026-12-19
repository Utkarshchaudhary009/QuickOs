#!/usr/bin/env node
// Capture a real GitHub Actions OIDC token and validate/decode its claims.
// Prints ONLY an allowlisted claim sample. Never prints the raw token.

import fs from 'node:fs';
import { decodeJwtUnsafe, validateClaims, buildExpectedFromEnv } from './verify.mjs';

const REQUEST_URL = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const REQUEST_TOKEN = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
const AUDIENCE = process.env.OIDC_AUDIENCE || 'quickos-spike';
const OUT_FILE = process.env.OIDC_CLAIMS_FILE || '';

const PRINT_CLAIMS = [
  'iss',
  'aud',
  'sub',
  'repository',
  'repository_id',
  'repository_owner',
  'repository_owner_id',
  'ref',
  'workflow_ref',
  'job_workflow_ref',
  'event_name',
  'exp',
  'iat',
  'nbf',
  'jti',
  'sha',
  'workflow',
  'workflow_sha',
  'job_workflow_sha',
  'run_id',
  'run_number',
  'actor',
  'actor_id',
  'runner_environment',
];

function fail(message) {
  console.error(`[oidc] ${message}`);
  process.exit(1);
}

async function main() {
  if (!REQUEST_URL || !REQUEST_TOKEN) {
    fail('ACTIONS_ID_TOKEN_REQUEST_URL/TOKEN missing (needs id-token: write)');
  }

  const url = new URL(REQUEST_URL);
  url.searchParams.set('audience', AUDIENCE);

  const started = Date.now();
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${REQUEST_TOKEN}`, accept: 'application/json' },
  });
  if (!response.ok) {
    fail(`token request failed: HTTP ${response.status}`);
  }
  const body = await response.json();
  const token = body && body.value;
  if (typeof token !== 'string' || token.split('.').length !== 3) {
    fail('token response malformed');
  }
  const requestMs = Date.now() - started;

  const { header, payload } = decodeJwtUnsafe(token);

  const sample = {};
  for (const key of PRINT_CLAIMS) {
    if (payload[key] !== undefined) sample[key] = payload[key];
  }

  const expected = buildExpectedFromEnv(process.env);
  expected.audience = AUDIENCE;
  const validation = validateClaims(payload, expected, { now: Math.floor(Date.now() / 1000) });

  const evidence = {
    capturedAt: new Date().toISOString(),
    requestMs,
    audienceRequested: AUDIENCE,
    header: { alg: header.alg, typ: header.typ, kid: header.kid },
    claims: sample,
    validation: {
      ok: validation.ok,
      errors: validation.errors,
      warnings: validation.warnings,
    },
  };

  console.log('[oidc] decoded claims (allowlist, no token):');
  console.log(JSON.stringify(sample, null, 2));
  console.log(`[oidc] validation ok=${validation.ok} errors=${JSON.stringify(validation.errors)} warnings=${JSON.stringify(validation.warnings)} requestMs=${requestMs}`);

  if (OUT_FILE) {
    fs.writeFileSync(OUT_FILE, JSON.stringify(evidence, null, 2) + '\n');
  }
  if (!validation.ok) process.exitCode = 1;
}

main().catch((err) => {
  fail(`capture error: ${err.message || err}`);
});
