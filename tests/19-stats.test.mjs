import test from 'node:test';
import assert from 'node:assert/strict';

import { percentile, statsOf, stageRollup, summarize } from '../src/stats.mjs';
import { normalizeTrace, SCHEMA_VERSION } from '../src/trace.mjs';

function traceOf(id, spans, sloMs) {
  return normalizeTrace({
    schema: SCHEMA_VERSION,
    id,
    spans,
    slo: sloMs ? { time_to_first_audio_ms: sloMs } : undefined,
  });
}

test('percentile interpolates between closest ranks', () => {
  assert.equal(percentile([1, 2, 3, 4], 50), 2.5);
  assert.equal(percentile([1, 2, 3, 4], 0), 1);
  assert.equal(percentile([1, 2, 3, 4], 100), 4);
  assert.equal(percentile([10], 95), 10);
  assert.equal(percentile([], 50), null);
});

test('percentile rejects a p outside 0 to 100', () => {
  assert.throws(() => percentile([1, 2], -1), RangeError);
  assert.throws(() => percentile([1, 2], 101), RangeError);
});

test('percentile does not mutate its input', () => {
  const values = [5, 1, 3];
  percentile(values, 50);
  assert.deepEqual(values, [5, 1, 3]);
});

test('statsOf on an empty list returns nulls', () => {
  assert.deepEqual(statsOf([]), {
    count: 0,
    min: null,
    p50: null,
    p90: null,
    p95: null,
    p99: null,
    max: null,
  });
});

test('statsOf reports min, percentiles and max', () => {
  const stats = statsOf([100, 200, 300, 400]);
  assert.equal(stats.count, 4);
  assert.equal(stats.min, 100);
  assert.equal(stats.max, 400);
  assert.equal(stats.p50, 250);
});

test('stage rollup shares sum to one', () => {
  const traces = [
    traceOf('a', [
      { stage: 'stt', start_ms: 0, dur_ms: 200 },
      { stage: 'llm', start_ms: 200, dur_ms: 400 },
      { stage: 'tts', start_ms: 600, dur_ms: 100 },
    ]),
    traceOf('b', [
      { stage: 'stt', start_ms: 0, dur_ms: 300 },
      { stage: 'llm', start_ms: 300, dur_ms: 200 },
      { stage: 'tts', start_ms: 500, dur_ms: 150 },
    ]),
  ];
  const rows = stageRollup(traces);
  const totalShare = rows.reduce((sum, row) => sum + row.share, 0);
  assert.ok(Math.abs(totalShare - 1) < 1e-9);
  assert.equal(rows[0].stage, 'llm');
});

test('stage rollup leaves playback out of the first-audio window', () => {
  const traces = [
    traceOf('a', [
      { stage: 'stt', start_ms: 0, dur_ms: 200 },
      { stage: 'tts', start_ms: 200, dur_ms: 100 },
      { stage: 'playback', start_ms: 300, dur_ms: 2000 },
    ]),
  ];
  const stages = stageRollup(traces).map((row) => row.stage);
  assert.deepEqual(stages.includes('playback'), false);
});

test('summarize counts turns over the declared SLO', () => {
  const traces = [
    traceOf('fast', [{ stage: 'tts', start_ms: 0, dur_ms: 900 }], 1000),
    traceOf('slow', [{ stage: 'tts', start_ms: 0, dur_ms: 1400 }], 1000),
    traceOf('slowest', [{ stage: 'tts', start_ms: 0, dur_ms: 1600 }], 1000),
  ];
  const summary = summarize(traces);
  assert.equal(summary.count, 3);
  assert.equal(summary.slo.limit_ms, 1000);
  assert.equal(summary.slo.breaches, 2);
  assert.ok(Math.abs(summary.slo.breach_rate - 2 / 3) < 1e-9);
  assert.equal(summary.ttfa.p50, 1400);
});

test('summarize accepts an SLO override', () => {
  const traces = [traceOf('a', [{ stage: 'tts', start_ms: 0, dur_ms: 900 }], 1000)];
  const summary = summarize(traces, { sloMs: 500 });
  assert.equal(summary.slo.limit_ms, 500);
  assert.equal(summary.slo.breaches, 1);
});

test('summarize on an empty list is quiet, not broken', () => {
  const summary = summarize([]);
  assert.equal(summary.count, 0);
  assert.equal(summary.ttfa.p50, null);
  assert.equal(summary.worstStage, null);
  assert.equal(summary.slo.limit_ms, null);
});
