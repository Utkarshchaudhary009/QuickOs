#!/usr/bin/env node
// External self-chain orchestrator (runs outside GitHub Actions, using an
// authenticated GH_TOKEN). Dispatches predecessor generation 1, waits for its
// published Quick Tunnel URL, dispatches successor generation 2 while gen 1 is
// still alive, continuously probes both gates from the public internet, and
// measures the real overlap/handoff gap, startup times, and final conclusions.
//
// Reads live state from the `spike-state` branch (non-secret: URL/generation/
// timings) via the GitHub API. Prints only non-secret timings/URLs.

import fs from 'node:fs';

const API = 'https://api.github.com';
const REPO = process.env.GITHUB_REPOSITORY || 'Utkarshchaudhary009/QuickOs';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const WORKFLOW = process.env.WORKFLOW_FILE || 'spike-selfchain.yml';
const REF = process.env.TARGET_REF || 'main';
const STATE_BRANCH = process.env.STATE_BRANCH || 'spike-state';
const HOLD_SECONDS = Number(process.env.HOLD_SECONDS || 180);
const PROBE_INTERVAL_MS = Number(process.env.PROBE_INTERVAL_MS || 500);
const OUT_FILE = process.env.ORCH_RESULTS_FILE || '/tmp/quickos-selfchain-orchestrator.json';
const SOAK_SUCCESSOR = process.env.SOAK_SUCCESSOR !== 'false';

if (!TOKEN) {
  console.error('[orchestrator] GH_TOKEN is required');
  process.exit(2);
}

const log = (msg) => console.log(`[orchestrator] ${msg}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, { method = 'GET', body, raw = false, allow404 = false } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'quickos-selfchain-orchestrator',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (allow404 && res.status === 404) return { ok: false, status: 404, body: null };
  const text = await res.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  return { ok: res.ok, status: res.status, body: raw ? text : parsed };
}

async function dispatch(generation, soak) {
  const at = new Date().toISOString();
  const res = await api(`/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    body: {
      ref: REF,
      inputs: {
        generation: String(generation),
        hold_seconds: String(HOLD_SECONDS),
        soak: soak ? 'true' : 'false',
      },
    },
  });
  if (!res.ok) {
    throw new Error(`dispatch gen ${generation} failed: HTTP ${res.status} ${JSON.stringify(res.body)}`);
  }
  log(`dispatched gen ${generation} soak=${soak} at ${at}`);
  return at;
}

async function findRun(generation, sinceIso, excludeIds = []) {
  const since = Date.parse(sinceIso) - 5000;
  const re = new RegExp(`gen ${generation}\\b`);
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const res = await api(
      `/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=30`,
    );
    if (res.ok && Array.isArray(res.body?.workflow_runs)) {
      const candidates = res.body.workflow_runs
        .filter(
          (r) =>
            !excludeIds.includes(r.id) &&
            re.test(r.display_title || '') &&
            Date.parse(r.created_at) >= since,
        )
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      if (candidates.length > 0) {
        const run = candidates[0];
        log(`run found for gen ${generation}: id=${run.id} created=${run.created_at} title="${run.display_title}"`);
        return run;
      }
    }
    await sleep(2500);
  }
  throw new Error(`could not find workflow run for gen ${generation}`);
}

async function waitState(generation, phase, timeoutMs) {
  const path = `/repos/${REPO}/contents/state/gen-${generation}-${phase}.json?ref=${STATE_BRANCH}&_=${Date.now()}`;
  const deadline = Date.now() + timeoutMs;
  let lastStatus = null;
  while (Date.now() < deadline) {
    const res = await api(path, { raw: true, allow404: true });
    lastStatus = res.status;
    if (res.ok && res.body) {
      try {
        return JSON.parse(res.body);
      } catch {
        // try again
      }
    }
    await sleep(1500);
  }
  throw new Error(`timed out waiting for gen ${generation} ${phase} state (last HTTP ${lastStatus})`);
}

async function waitRunCompletion(runId, timeoutMs = 15 * 60 * 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await api(`/repos/${REPO}/actions/runs/${runId}`);
    if (res.ok && res.body?.status === 'completed') {
      return { conclusion: res.body.conclusion, status: res.body.status, completed_at: res.body.completed_at };
    }
    await sleep(5000);
  }
  throw new Error(`timed out waiting for run ${runId} to complete`);
}

async function httpProbe(url, timeoutMs = 2500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, { redirect: 'manual', signal: ctrl.signal });
    const body = await res.text();
    return { status: res.status, ms: Date.now() - started, body };
  } catch (err) {
    return { status: 0, ms: Date.now() - started, error: String(err.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

function parseHealth(probe, generation) {
  if (probe.status !== 200) return { ok: false, status: probe.status, ms: probe.ms };
  try {
    const data = JSON.parse(probe.body);
    return { ok: data.ok === true && data.generation === generation, generation: data.generation, ms: probe.ms };
  } catch {
    return { ok: false, status: probe.status, ms: probe.ms, error: 'bad json' };
  }
}

async function runProbeLoop({ gen1Url, gen2Url, control }) {
  const startedAt = Date.now();
  const samples = [];
  let successes = 0;
  let failures = 0;
  let lastSuccessAt = null;
  let maxGapMs = 0;
  let gen1First = null;
  let gen1Last = null;
  let gen2First = null;
  let gen2Last = null;
  let gen1Successes = 0;
  let gen2Successes = 0;

  while (!control.stop) {
    const tick = Date.now();
    const [h1, h2] = await Promise.all([
      !control.skipGen1 && gen1Url ? httpProbe(`${gen1Url}/healthz`).then((p) => parseHealth(p, 1)) : Promise.resolve({ ok: false, skipped: true }),
      gen2Url ? httpProbe(`${gen2Url}/healthz`).then((p) => parseHealth(p, 2)) : Promise.resolve({ ok: false, skipped: true }),
    ]);
    const now = Date.now();
    if (h1.ok) {
      gen1Successes += 1;
      if (gen1First === null) gen1First = now;
      gen1Last = now;
    }
    if (h2.ok) {
      gen2Successes += 1;
      if (gen2First === null) gen2First = now;
      gen2Last = now;
    }
    const chosen = h2.ok ? 2 : h1.ok ? 1 : null;
    if (chosen) {
      successes += 1;
      if (lastSuccessAt !== null) maxGapMs = Math.max(maxGapMs, now - lastSuccessAt);
      lastSuccessAt = now;
    } else {
      failures += 1;
    }
    samples.push({
      at: new Date(tick).toISOString(),
      gen1: h1.ok,
      gen2: h2.ok,
      chosen,
      gen1Ms: h1.ms ?? null,
      gen2Ms: h2.ms ?? null,
    });
    const wait = Math.max(0, PROBE_INTERVAL_MS - (Date.now() - tick));
    if (wait > 0) await sleep(wait);
  }

  return {
    intervalMs: PROBE_INTERVAL_MS,
    durationMs: Date.now() - startedAt,
    ticks: samples.length,
    successes,
    failures,
    maxGapBetweenSuccessesMs: maxGapMs,
    gen1Successes,
    gen2Successes,
    gen1FirstHealthyAt: gen1First ? new Date(gen1First).toISOString() : null,
    gen1LastHealthyAt: gen1Last ? new Date(gen1Last).toISOString() : null,
    gen2FirstHealthyAt: gen2First ? new Date(gen2First).toISOString() : null,
    gen2LastHealthyAt: gen2Last ? new Date(gen2Last).toISOString() : null,
    failuresSample: samples.filter((s) => s.chosen === null).slice(0, 10),
  };
}

async function main() {
  const result = {
    startedAt: new Date().toISOString(),
    repo: REPO,
    workflow: WORKFLOW,
    ref: REF,
    holdSeconds: HOLD_SECONDS,
    probeIntervalMs: PROBE_INTERVAL_MS,
    steps: {},
  };

  // 1. Predecessor gen 1.
  const t1DispatchIso = await dispatch(1, false);
  result.steps.gen1DispatchAt = t1DispatchIso;
  const run1 = await findRun(1, t1DispatchIso);
  result.steps.gen1RunId = run1.id;
  result.steps.gen1RunCreatedAt = run1.created_at;

  const gen1Healthy = await waitState(1, 'healthy', 240000);
  const t1HealthyAt = gen1Healthy.publishedAt || gen1Healthy.timings?.healthyAt;
  log(`gen 1 healthy: url=${gen1Healthy.url} published=${t1HealthyAt} authOk=${gen1Healthy.authOk}`);
  result.steps.gen1Healthy = {
    publishedAt: t1HealthyAt,
    url: gen1Healthy.url,
    authOk: gen1Healthy.authOk,
    timings: gen1Healthy.timings,
    authChecks: gen1Healthy.authChecks,
    fromRunCreatedMs: Date.parse(t1HealthyAt) - Date.parse(run1.created_at),
  };
  if (!gen1Healthy.url || !gen1Healthy.authOk) {
    throw new Error('gen 1 did not publish a healthy URL with passing auth checks');
  }

  // 2. Successor gen 2 launched while gen 1 is still alive (soaking).
  const gen2UrlPre = await httpProbe(`${gen1Healthy.url}/healthz`);
  log(`pre-successor gen 1 healthz status=${gen2UrlPre.status}`);
  const t2DispatchIso = await dispatch(2, SOAK_SUCCESSOR);
  result.steps.gen2DispatchAt = t2DispatchIso;
  const run2 = await findRun(2, t2DispatchIso);
  result.steps.gen2RunId = run2.id;
  result.steps.gen2RunCreatedAt = run2.created_at;

  const gen2Healthy = await waitState(2, 'healthy', 240000);
  const t2HealthyAt = gen2Healthy.publishedAt || gen2Healthy.timings?.healthyAt;
  log(`gen 2 healthy: url=${gen2Healthy.url} published=${t2HealthyAt} authOk=${gen2Healthy.authOk}`);
  result.steps.gen2Healthy = {
    publishedAt: t2HealthyAt,
    url: gen2Healthy.url,
    authOk: gen2Healthy.authOk,
    timings: gen2Healthy.timings,
    authChecks: gen2Healthy.authChecks,
    fromRunCreatedMs: Date.parse(t2HealthyAt) - Date.parse(run2.created_at),
  };
  if (!gen2Healthy.url || !gen2Healthy.authOk) {
    throw new Error('gen 2 did not publish a healthy URL with passing auth checks');
  }

  // 3. External unauth auth-boundary checks on both public URLs.
  const [unauth1, unauth2] = await Promise.all([
    httpProbe(`${gen1Healthy.url}/`),
    httpProbe(`${gen2Healthy.url}/`),
  ]);
  result.steps.externalUnauth = {
    gen1Status: unauth1.status,
    gen2Status: unauth2.status,
    both401: unauth1.status === 401 && unauth2.status === 401,
  };
  log(`external unauth: gen1=${unauth1.status} gen2=${unauth2.status}`);

  // 4. Continuous public probe of both gates until predecessor ends + margin.
  const control = { stop: false, skipGen1: false };
  const probePromise = runProbeLoop({
    gen1Url: gen1Healthy.url,
    gen2Url: gen2Healthy.url,
    control,
  });

  // Confirm predecessor is still alive right after successor is healthy.
  const preEndProbe = await httpProbe(`${gen1Healthy.url}/healthz`);
  result.steps.gen1AliveAfterSuccessorHealthy = {
    at: new Date().toISOString(),
    ok: parseHealth(preEndProbe, 1).ok,
    status: preEndProbe.status,
  };

  const gen1Done = await waitState(1, 'done', 420000);
  log(`gen 1 done: endedAt=${gen1Done.endedAt}`);
  result.steps.gen1Done = {
    endedAt: gen1Done.endedAt,
    timings: gen1Done.timings,
    authOk: gen1Done.authOk,
    soak: gen1Done.soak,
    hold: gen1Done.hold,
  };
  control.skipGen1 = true;

  // Successor must remain healthy after predecessor loss.
  await sleep(5000);
  const postEndHealth = await httpProbe(`${gen2Healthy.url}/healthz`);
  const postEndUnauth = await httpProbe(`${gen2Healthy.url}/`);
  result.steps.gen2AfterGen1Done = {
    at: new Date().toISOString(),
    healthStatus: postEndHealth.status,
    healthOk: parseHealth(postEndHealth, 2).ok,
    unauthStatus: postEndUnauth.status,
  };
  log(`post-gen1 gen2 health=${postEndHealth.status} unauth=${postEndUnauth.status}`);

  await sleep(3000);
  control.stop = true;
  const probe = await probePromise;
  result.steps.probe = probe;

  // 5. Wait for both workflow runs to complete.
  const [run1Done, run2Done] = await Promise.all([
    waitRunCompletion(run1.id),
    waitRunCompletion(run2.id),
  ]);
  result.steps.gen1Run = { id: run1.id, ...run1Done };
  result.steps.gen2Run = { id: run2.id, ...run2Done };
  log(`run conclusions: gen1=${run1Done.conclusion} gen2=${run2Done.conclusion}`);

  // Retrieve final state files for the record.
  const gen2Done = await waitState(2, 'done', 60000);
  result.steps.gen2Done = {
    endedAt: gen2Done.endedAt,
    timings: gen2Done.timings,
    authOk: gen2Done.authOk,
    soak: gen2Done.soak,
    hold: gen2Done.hold,
  };

  // 6. Derived overlap/handoff measurements.
  const tPredLoss = probe.gen1LastHealthyAt ? Date.parse(probe.gen1LastHealthyAt) : Date.parse(gen1Done.endedAt);
  const tSuccHealthy = probe.gen2FirstHealthyAt
    ? Date.parse(probe.gen2FirstHealthyAt)
    : Date.parse(t2HealthyAt);
  const tPredEnded = Date.parse(gen1Done.endedAt);
  const tSuccEnded = Date.parse(gen2Done.endedAt);
  const tSuccPublished = Date.parse(t2HealthyAt);
  result.overlap = {
    gen1HealthyPublishedAt: t1HealthyAt,
    gen2HealthyPublishedAt: t2HealthyAt,
    gen1EndedAt: gen1Done.endedAt,
    gen2EndedAt: gen2Done.endedAt,
    successorHealthyBeforePredecessorEnd: tSuccPublished < tPredEnded,
    overlapPublishedMs: tPredEnded - tSuccPublished,
    observedOverlapMs: probe.gen1LastHealthyAt && probe.gen2FirstHealthyAt
      ? Date.parse(probe.gen1LastHealthyAt) - Date.parse(probe.gen2FirstHealthyAt)
      : null,
    successorHealthyBeforeObservedPredecessorLoss:
      probe.gen2FirstHealthyAt && probe.gen1LastHealthyAt
        ? Date.parse(probe.gen2FirstHealthyAt) < Date.parse(probe.gen1LastHealthyAt)
        : null,
    // negative = successor was healthy before predecessor was last seen healthy
    handoffDeltaMs: tSuccHealthy - tPredLoss,
    continuousProbeGapMs: probe.maxGapBetweenSuccessesMs,
    successorAliveAfterPredecessorEnd: Boolean(
      result.steps.gen2AfterGen1Done?.healthOk && result.steps.gen2AfterGen1Done?.unauthStatus === 401,
    ),
    totalCombinedGenerationSpanMs: tSuccEnded - Date.parse(t1HealthyAt),
  };

  result.finishedAt = new Date().toISOString();
  fs.writeFileSync(OUT_FILE, JSON.stringify(result, null, 2) + '\n');
  log(`wrote ${OUT_FILE}`);
  log(
    `SUMMARY gen1Run=${run1.id}(${run1Done.conclusion}) gen2Run=${run2.id}(${run2Done.conclusion}) overlapMs=${result.overlap.observedOverlapMs} handoffDeltaMs=${result.overlap.handoffDeltaMs} maxProbeGapMs=${probe.maxGapBetweenSuccessesMs} failures=${probe.failures}/${probe.ticks} successorAliveAfter=${result.overlap.successorAliveAfterPredecessorEnd}`,
  );
}

main().catch((err) => {
  console.error(`[orchestrator] fatal: ${err.stack || err.message || err}`);
  process.exitCode = 1;
});
