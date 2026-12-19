#!/usr/bin/env node
// Publish ephemeral, non-secret self-chain state to an isolated git branch
// (`spike-state`) so a concurrent workflow run and an external poller can read
// it while the job is still running.
//
// Only tunnel URL, generation, phase, and timings are published. Tickets,
// cookies, session tokens, and OIDC tokens are never included. The branch is
// public, so treat tunnel URLs as public capability URLs (they die with the job).
//
// Usage: node state.mjs <phase> [extra-json-file]
// Requires: GITHUB_REPOSITORY, GH_TOKEN (contents: write), GENERATION.

import fs from 'node:fs';

const API = 'https://api.github.com';
const REPO = process.env.GITHUB_REPOSITORY || '';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const BRANCH = process.env.STATE_BRANCH || 'spike-state';
const GENERATION = Number(process.env.GENERATION || 0);
const PHASE = process.argv[2] || 'update';
const EXTRA_FILE = process.argv[3] || process.env.STATE_EXTRA_FILE || '';
const MAX_ATTEMPTS = Number(process.env.STATE_MAX_ATTEMPTS || 6);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function api(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'quickos-spike-state',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = null;
  if (!raw && text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  return { ok: res.ok, status: res.status, body: raw ? text : parsed };
}

export async function ensureBranch() {
  const existing = await api(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
  if (existing.ok) return;
  if (existing.status !== 404) {
    throw new Error(`state branch lookup failed: HTTP ${existing.status}`);
  }
  const repoInfo = await api(`/repos/${REPO}`);
  if (!repoInfo.ok) throw new Error(`repo lookup failed: HTTP ${repoInfo.status}`);
  const defaultBranch = repoInfo.body.default_branch;
  const head = await api(`/repos/${REPO}/git/ref/heads/${defaultBranch}`);
  if (!head.ok) throw new Error(`default branch lookup failed: HTTP ${head.status}`);
  const created = await api(`/repos/${REPO}/git/refs`, {
    method: 'POST',
    body: { ref: `refs/heads/${BRANCH}`, sha: head.body.object.sha },
  });
  if (!created.ok && created.status !== 422) {
    throw new Error(`state branch create failed: HTTP ${created.status}`);
  }
}

function loadExtra() {
  if (!EXTRA_FILE) return {};
  try {
    return JSON.parse(fs.readFileSync(EXTRA_FILE, 'utf8'));
  } catch {
    return {};
  }
}

export async function publishState(phase, extra = {}) {
  if (!REPO || !TOKEN) {
    throw new Error('GITHUB_REPOSITORY and GH_TOKEN are required to publish state');
  }
  if (!Number.isFinite(GENERATION) || GENERATION <= 0) {
    throw new Error('GENERATION must be a positive number');
  }
  await ensureBranch();

  const payload = {
    schema: 1,
    generation: GENERATION,
    phase,
    publishedAt: new Date().toISOString(),
    runId: process.env.GITHUB_RUN_ID || null,
    runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
    workflowRef: process.env.GITHUB_WORKFLOW_REF || null,
    ref: process.env.GITHUB_REF || null,
    sha: process.env.GITHUB_SHA || null,
    job: process.env.GITHUB_JOB || null,
    ...extra,
  };
  const path = `state/gen-${GENERATION}-${phase}.json`;
  const content = Buffer.from(JSON.stringify(payload, null, 2) + '\n').toString('base64');
  const message = `spike-state: gen ${GENERATION} ${phase} (run ${process.env.GITHUB_RUN_ID || 'local'})`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const put = await api(`/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      body: { message, content, branch: BRANCH },
    });
    if (put.ok) {
      console.log(`[state] published ${path} commit=${put.body?.commit?.sha?.slice(0, 12) || '?'}`);
      return put.body;
    }
    if (put.status === 422) {
      // Path may already exist from a retried request; overwrite it explicitly.
      const current = await api(`/repos/${REPO}/contents/${path}?ref=${BRANCH}`);
      if (current.ok && current.body?.sha) {
        const update = await api(`/repos/${REPO}/contents/${path}`, {
          method: 'PUT',
          body: { message, content, branch: BRANCH, sha: current.body.sha },
        });
        if (update.ok) {
          console.log(`[state] updated ${path}`);
          return update.body;
        }
      }
    }
    if (![409, 422, 500, 502, 503, 504].includes(put.status)) {
      throw new Error(`state publish failed for ${path}: HTTP ${put.status}`);
    }
    await sleep(250 * attempt);
  }
  throw new Error(`state publish failed for ${path} after ${MAX_ATTEMPTS} attempts`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  publishState(PHASE, loadExtra()).catch((err) => {
    console.error(`[state] fatal: ${err.message || err}`);
    process.exitCode = 1;
  });
}
