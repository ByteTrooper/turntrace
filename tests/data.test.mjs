import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { validateTrace, normalizeTrace } from '../src/trace.mjs';
import { summarize } from '../src/stats.mjs';
import { generateBundle, serializeBundle, DEFAULT_SEED, DEFAULT_COUNT } from '../scripts/gen-traces.mjs';

const dataUrl = new URL('../data/traces.json', import.meta.url);
const raw = readFileSync(dataUrl, 'utf8');
const bundle = JSON.parse(raw);

test('the bundled data is a bundle of traces', () => {
  assert.equal(bundle.bundle, 'turntrace-bundle/v0.1');
  assert.ok(Array.isArray(bundle.traces));
  assert.equal(bundle.traces.length, DEFAULT_COUNT);
});

test('every bundled trace validates', () => {
  for (const trace of bundle.traces) {
    const result = validateTrace(trace, { path: trace?.id ?? 'bundle' });
    assert.deepEqual(result.errors, [], `trace ${trace?.id} should validate`);
    assert.deepEqual(result.warnings, [], `trace ${trace?.id} should have no warnings`);
  }
});

test('trace ids are unique', () => {
  const ids = bundle.traces.map((trace) => trace.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('bundled traces are synthetic, never recorded', () => {
  for (const trace of bundle.traces) {
    assert.equal(trace.source, 'synthetic');
  }
});

test('the committed data matches the generator byte for byte', () => {
  const generated = serializeBundle(generateBundle({ seed: DEFAULT_SEED, count: DEFAULT_COUNT }));
  assert.equal(raw, generated, 'data/traces.json is stale: run npm run traces');
});

test('the generator is deterministic for a seed and differs across seeds', () => {
  const first = serializeBundle(generateBundle({ seed: 7, count: 4 }));
  const second = serializeBundle(generateBundle({ seed: 7, count: 4 }));
  const other = serializeBundle(generateBundle({ seed: 8, count: 4 }));
  assert.equal(first, second);
  assert.notEqual(first, other);
});

test('the bundled set produces a usable summary', () => {
  const traces = bundle.traces.map(normalizeTrace);
  const summary = summarize(traces);
  assert.equal(summary.count, DEFAULT_COUNT);
  assert.ok(summary.ttfa.p50 > 0);
  assert.ok(summary.ttfa.p95 >= summary.ttfa.p50);
  assert.ok(summary.slo.limit_ms > 0);
  assert.ok(summary.byStage.length >= 4);
  assert.ok(summary.byStage.every((row) => row.stage !== 'playback'));
});
