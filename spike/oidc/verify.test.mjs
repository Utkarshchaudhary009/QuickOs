import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeJwtUnsafe, validateClaims, GITHUB_ISSUER } from './verify.mjs';

const now = 2_000_000_000;

function basePayload(overrides = {}) {
  return {
    iss: GITHUB_ISSUER,
    aud: 'quickos-spike',
    repository: 'Utkarshchaudhary009/QuickOs',
    repository_id: '123456789',
    repository_owner: 'Utkarshchaudhary009',
    repository_owner_id: '987654321',
    ref: 'refs/heads/main',
    workflow_ref: 'Utkarshchaudhary009/QuickOs/.github/workflows/spike-runtime.yml@refs/heads/main',
    job_workflow_ref: 'Utkarshchaudhary009/QuickOs/.github/workflows/spike-runtime.yml@refs/heads/main',
    event_name: 'workflow_dispatch',
    exp: now + 300,
    iat: now - 5,
    nbf: now - 5,
    jti: 'jti-abc-123',
    ...overrides,
  };
}

const expected = {
  issuer: GITHUB_ISSUER,
  audience: 'quickos-spike',
  repositoryId: '123456789',
  repositoryOwnerId: '987654321',
  repository: 'Utkarshchaudhary009/QuickOs',
  ref: 'refs/heads/main',
  workflowRef:
    'Utkarshchaudhary009/QuickOs/.github/workflows/spike-runtime.yml@refs/heads/main',
  jobWorkflowRef:
    'Utkarshchaudhary009/QuickOs/.github/workflows/spike-runtime.yml@refs/heads/main',
  eventName: 'workflow_dispatch',
  allowedEvents: ['workflow_dispatch'],
};

test('valid claim set passes', () => {
  const result = validateClaims(basePayload(), expected, { now });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.jti, 'jti-abc-123');
});

test('array audience containing expected passes', () => {
  const result = validateClaims(basePayload({ aud: ['other', 'quickos-spike'] }), expected, { now });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
});

test('wrong audience fails', () => {
  const result = validateClaims(basePayload({ aud: 'staging.api.example' }), expected, { now });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /aud mismatch/);
});

test('expired token fails', () => {
  const result = validateClaims(basePayload({ exp: now - 120 }), expected, { now });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /expired/);
});

test('future iat fails', () => {
  const result = validateClaims(basePayload({ iat: now + 300 }), expected, { now });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /iat is in the future/);
});

test('wrong repository id fails', () => {
  const result = validateClaims(basePayload({ repository_id: '111111111' }), expected, { now });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /repository_id mismatch/);
});

test('wrong repository owner id fails', () => {
  const result = validateClaims(basePayload({ repository_owner_id: '222222222' }), expected, { now });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /repository_owner_id mismatch/);
});

test('wrong workflow ref fails', () => {
  const result = validateClaims(
    basePayload({ workflow_ref: 'evil/repo/.github/workflows/pwn.yml@refs/heads/main' }),
    expected,
    { now },
  );
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /workflow_ref mismatch/);
});

test('wrong ref fails', () => {
  const result = validateClaims(basePayload({ ref: 'refs/heads/feature' }), expected, { now });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /ref mismatch/);
});

test('wrong event fails and PR events rejected', () => {
  const wrong = validateClaims(basePayload({ event_name: 'push' }), expected, { now });
  assert.equal(wrong.ok, false);
  assert.match(wrong.errors.join(' '), /event_name/);

  const pr = validateClaims(basePayload({ event_name: 'pull_request' }), expected, { now });
  assert.equal(pr.ok, false);
  assert.match(pr.errors.join(' '), /pull request event/);
});

test('pull request ref is rejected', () => {
  const result = validateClaims(
    basePayload({ ref: 'refs/pull/42/merge', event_name: 'workflow_dispatch' }),
    expected,
    { now },
  );
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /pull request ref/);
});

test('missing jti fails; replayed jti fails', () => {
  const missing = validateClaims(basePayload({ jti: '' }), expected, { now });
  assert.equal(missing.ok, false);
  assert.match(missing.errors.join(' '), /jti missing/);

  const seen = new Set(['jti-abc-123']);
  const replay = validateClaims(basePayload(), expected, { now, seenJti: seen });
  assert.equal(replay.ok, false);
  assert.match(replay.errors.join(' '), /jti replay/);

  const fresh = validateClaims(basePayload({ jti: 'jti-new' }), expected, {
    now,
    seenJti: seen,
    recordJti: true,
  });
  assert.equal(fresh.ok, true);
  assert.equal(seen.has('jti-new'), true);
});

test('decodeJwtUnsafe rejects malformed tokens', () => {
  assert.throws(() => decodeJwtUnsafe('not-a-jwt'), /expected 3 segments/);
  assert.throws(() => decodeJwtUnsafe('a.b.c'), /invalid JSON/);
});

test('decodeJwtUnsafe decodes payload', () => {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'k1' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ iss: GITHUB_ISSUER })).toString('base64url');
  const { header: h, payload: p } = decodeJwtUnsafe(`${header}.${payload}.sig`);
  assert.equal(h.alg, 'RS256');
  assert.equal(p.iss, GITHUB_ISSUER);
});
