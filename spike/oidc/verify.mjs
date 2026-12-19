// Pure claim-validation contract for GitHub OIDC tokens.
// Signature verification against GitHub's JWKS is intentionally left to the
// Phase 2 bootstrap service (needs a trusted backend + replay store).
// This module is standalone and reused by the spike capture script and tests.

export const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';

export function decodeJwtUnsafe(token) {
  if (typeof token !== 'string') throw new TypeError('JWT must be a string');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('malformed JWT: expected 3 segments');
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('malformed JWT: invalid JSON segment');
  }
  if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') {
    throw new Error('malformed JWT: segments must be JSON objects');
  }
  return { header, payload, signature: parts[2] };
}

function sameId(actual, expected) {
  if (actual === undefined || actual === null || expected === undefined || expected === null) {
    return false;
  }
  return String(actual) === String(expected);
}

function audienceIncludes(aud, expected) {
  if (Array.isArray(aud)) return aud.includes(expected);
  return aud === expected;
}

export function validateClaims(payload, expected, options = {}) {
  const errors = [];
  const warnings = [];
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const skew = options.clockSkewSeconds ?? 60;
  const issuer = expected.issuer ?? GITHUB_ISSUER;

  if (!expected.audience) errors.push('expected.audience is required');

  if (payload.iss !== issuer) {
    errors.push(`iss mismatch: got ${JSON.stringify(payload.iss)}`);
  }
  if (!audienceIncludes(payload.aud, expected.audience)) {
    errors.push(`aud mismatch: expected ${JSON.stringify(expected.audience)}`);
  }
  if (!sameId(payload.repository_id, expected.repositoryId)) {
    errors.push(
      `repository_id mismatch: expected ${JSON.stringify(expected.repositoryId)} got ${JSON.stringify(payload.repository_id)}`,
    );
  }
  if (!sameId(payload.repository_owner_id, expected.repositoryOwnerId)) {
    errors.push(
      `repository_owner_id mismatch: expected ${JSON.stringify(expected.repositoryOwnerId)} got ${JSON.stringify(payload.repository_owner_id)}`,
    );
  }
  if (expected.repository !== undefined && payload.repository !== expected.repository) {
    errors.push(
      `repository mismatch: expected ${JSON.stringify(expected.repository)} got ${JSON.stringify(payload.repository)}`,
    );
  }
  if (expected.ref !== undefined && payload.ref !== expected.ref) {
    errors.push(`ref mismatch: expected ${JSON.stringify(expected.ref)} got ${JSON.stringify(payload.ref)}`);
  }
  if (expected.workflowRef !== undefined && payload.workflow_ref !== expected.workflowRef) {
    errors.push(
      `workflow_ref mismatch: expected ${JSON.stringify(expected.workflowRef)} got ${JSON.stringify(payload.workflow_ref)}`,
    );
  }
  if (expected.jobWorkflowRef !== undefined) {
    if (payload.job_workflow_ref === undefined) {
      warnings.push('job_workflow_ref missing');
    } else if (payload.job_workflow_ref !== expected.jobWorkflowRef) {
      errors.push(
        `job_workflow_ref mismatch: expected ${JSON.stringify(expected.jobWorkflowRef)} got ${JSON.stringify(payload.job_workflow_ref)}`,
      );
    }
  }
  if (expected.eventName !== undefined && payload.event_name !== expected.eventName) {
    errors.push(
      `event_name mismatch: expected ${JSON.stringify(expected.eventName)} got ${JSON.stringify(payload.event_name)}`,
    );
  }

  const allowedEvents = expected.allowedEvents;
  if (Array.isArray(allowedEvents) && allowedEvents.length > 0 && !allowedEvents.includes(payload.event_name)) {
    errors.push(`event_name ${JSON.stringify(payload.event_name)} is not in allowedEvents`);
  }
  if (
    options.rejectPullRequestEvents !== false &&
    (payload.event_name === 'pull_request' || payload.event_name === 'pull_request_target')
  ) {
    errors.push(`pull request event ${payload.event_name} is rejected`);
  }

  if (typeof payload.exp !== 'number') errors.push('exp missing or not numeric');
  else if (payload.exp <= now - skew) errors.push('token expired');
  if (typeof payload.iat !== 'number') errors.push('iat missing or not numeric');
  else if (payload.iat > now + skew) errors.push('iat is in the future');
  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== 'number') errors.push('nbf not numeric');
    else if (payload.nbf > now + skew) errors.push('token not yet valid');
  }
  if (typeof payload.jti !== 'string' || payload.jti.length === 0) {
    errors.push('jti missing');
  } else if (options.seenJti) {
    const seen = options.seenJti;
    const isSeen = typeof seen.has === 'function' ? seen.has(payload.jti) : false;
    if (isSeen) errors.push('jti replay detected');
  }

  if (payload.ref && payload.ref.startsWith('refs/pull/')) {
    errors.push('pull request ref is rejected');
  }

  const result = {
    ok: errors.length === 0,
    errors,
    warnings,
    jti: typeof payload.jti === 'string' ? payload.jti : null,
  };
  if (result.ok && options.recordJti && options.seenJti && typeof options.seenJti.add === 'function') {
    options.seenJti.add(payload.jti);
  }
  return result;
}

export function buildExpectedFromEnv(env = process.env) {
  return {
    issuer: env.EXPECTED_ISSUER || GITHUB_ISSUER,
    audience: env.OIDC_AUDIENCE || env.EXPECTED_AUDIENCE || '',
    repositoryId: env.EXPECTED_REPOSITORY_ID || '',
    repositoryOwnerId: env.EXPECTED_OWNER_ID || '',
    repository: env.EXPECTED_REPOSITORY || env.GITHUB_REPOSITORY || '',
    ref: env.EXPECTED_REF || env.GITHUB_REF || '',
    workflowRef: env.EXPECTED_WORKFLOW_REF || env.GITHUB_WORKFLOW_REF || '',
    jobWorkflowRef: env.EXPECTED_JOB_WORKFLOW_REF || env.GITHUB_WORKFLOW_REF || undefined,
    eventName: env.EXPECTED_EVENT_NAME || env.GITHUB_EVENT_NAME || 'workflow_dispatch',
    allowedEvents: ['workflow_dispatch'],
  };
}
