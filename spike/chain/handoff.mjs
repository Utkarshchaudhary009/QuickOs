#!/usr/bin/env node
// Self-chain overlap dry-run / handoff gap measurement.
// This is a LOCAL simulation of generation handoff without the control plane or
// a real Quick Tunnel. A published state file holds the current generation URL
// (what the dashboard would poll). A probe loop follows it continuously while a
// successor generation starts, becomes healthy, takes the pointer atomically,
// and the predecessor drains. Also runs a no-overlap (cold) handoff for contrast.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const OUT_FILE = process.argv[2] || process.env.HANDOFF_RESULTS_FILE || '';
const PROBE_INTERVAL_MS = Number(process.env.HANDOFF_PROBE_MS || 20);
const OVERLAP_DRAIN_MS = Number(process.env.HANDOFF_DRAIN_MS || 400);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startGeneration(generation) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ generation }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(`generation=${generation}\n`);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        generation,
        server,
        port: address.port,
        url: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections?.();
          }),
      });
    });
  });
}

function writeStateAtomic(stateFile, value) {
  const tmp = `${stateFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value) + '\n');
  fs.renameSync(tmp, stateFile);
}

function readState(stateFile) {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return null;
  }
}

// Probe loop: follows the published state file and checks that the current URL
// answers 200. Tracks failures and the longest gap between successes.
async function runProbeLoop(stateFile, stopped) {
  const samples = [];
  let lastSuccessAt = null;
  let maxGapMs = 0;
  let failures = 0;
  let successes = 0;
  let lastUrl = null;
  const probeStart = Date.now();

  while (!stopped.value) {
    const loopStart = Date.now();
    const state = readState(stateFile);
    if (!state || !state.url) {
      failures++;
    } else {
      lastUrl = state.url;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1000);
        const res = await fetch(state.url, { signal: controller.signal, redirect: 'manual' });
        await res.arrayBuffer();
        clearTimeout(timer);
        if (res.status === 200) {
          successes++;
          const now = Date.now();
          if (lastSuccessAt !== null) {
            const gap = now - lastSuccessAt;
            if (gap > maxGapMs) maxGapMs = gap;
          }
          lastSuccessAt = now;
        } else {
          failures++;
        }
      } catch {
        failures++;
      }
    }
    samples.push({ at: loopStart, state: lastUrl });
    const elapsed = Date.now() - loopStart;
    const wait = Math.max(0, PROBE_INTERVAL_MS - elapsed);
    await sleep(wait);
  }

  return {
    durationMs: Date.now() - probeStart,
    probes: samples.length,
    successes,
    failures,
    maxGapBetweenSuccessesMs: maxGapMs,
  };
}

async function overlapScenario(workDir) {
  const stateFile = path.join(workDir, `state-overlap-${Date.now()}.json`);
  const stopped = { value: false };
  let gen1 = null;
  let gen2 = null;

  gen1 = await startGeneration(1);
  writeStateAtomic(stateFile, { generation: 1, url: gen1.url });

  const probePromise = runProbeLoop(stateFile, stopped);
  await sleep(PROBE_INTERVAL_MS * 15);

  const tStartSuccessor = Date.now();
  gen2 = await startGeneration(2);
  const health = await fetch(`${gen2.url}/health`);
  await health.arrayBuffer();
  const tSuccessorReady = Date.now();
  await sleep(PROBE_INTERVAL_MS * 10);

  const tSwitch = Date.now();
  writeStateAtomic(stateFile, { generation: 2, url: gen2.url });

  await sleep(OVERLAP_DRAIN_MS);
  const tPredExit = Date.now();
  await gen1.close();

  await sleep(OVERLAP_DRAIN_MS * 2);
  stopped.value = true;
  const probe = await probePromise;
  await gen2.close();

  return {
    mode: 'overlap',
    successorStartToHealthMs: tSuccessorReady - tStartSuccessor,
    healthToSwitchMs: tSwitch - tSuccessorReady,
    switchToPredecessorExitMs: tPredExit - tSwitch,
    drainMs: OVERLAP_DRAIN_MS,
    state: readState(stateFile),
    probe,
  };
}

async function coldScenario(workDir) {
  const stateFile = path.join(workDir, `state-cold-${Date.now()}.json`);
  const stopped = { value: false };
  let gen1 = null;
  let gen2 = null;

  gen1 = await startGeneration(1);
  writeStateAtomic(stateFile, { generation: 1, url: gen1.url });

  const probePromise = runProbeLoop(stateFile, stopped);
  await sleep(PROBE_INTERVAL_MS * 15);

  const tPredExit = Date.now();
  await gen1.close();
  await sleep(150);

  const tStartSuccessor = Date.now();
  gen2 = await startGeneration(2);
  const health = await fetch(`${gen2.url}/health`);
  await health.arrayBuffer();
  const tSuccessorReady = Date.now();
  writeStateAtomic(stateFile, { generation: 2, url: gen2.url });

  await sleep(OVERLAP_DRAIN_MS * 2);
  stopped.value = true;
  const probe = await probePromise;
  await gen2.close();

  return {
    mode: 'cold_no_overlap',
    predecessorExitToSuccessorStartMs: tStartSuccessor - tPredExit,
    successorStartToHealthMs: tSuccessorReady - tStartSuccessor,
    predecessorExitToSuccessorReadyMs: tSuccessorReady - tPredExit,
    state: readState(stateFile),
    probe,
  };
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quickos-handoff-'));
  console.log('[handoff] local overlap dry-run (no control plane, no tunnel URL change)');
  const overlap = await overlapScenario(workDir);
  console.log(
    `[handoff] overlap: maxGap=${overlap.probe.maxGapBetweenSuccessesMs}ms failures=${overlap.probe.failures}/${overlap.probe.probes} successorReady=${overlap.successorStartToHealthMs}ms`,
  );

  console.log('[handoff] local cold handoff (no overlap) for contrast');
  const cold = await coldScenario(workDir);
  console.log(
    `[handoff] cold: maxGap=${cold.probe.maxGapBetweenSuccessesMs}ms failures=${cold.probe.failures}/${cold.probe.probes} successorReady=${cold.successorStartToHealthMs}ms`,
  );

  const result = {
    generatedAt: new Date().toISOString(),
    note: 'Local process/state-file simulation only. Does not prove real Quick Tunnel URL overlap or dashboard publication.',
    probeIntervalMs: PROBE_INTERVAL_MS,
    overlap,
    cold,
  };
  if (OUT_FILE) fs.writeFileSync(OUT_FILE, JSON.stringify(result, null, 2) + '\n');
  fs.rmSync(workDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(`[handoff] fatal: ${err.message || err}`);
  process.exitCode = 1;
});
