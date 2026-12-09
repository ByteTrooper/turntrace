import test from 'node:test';
import assert from 'node:assert/strict';

import { layoutWaterfall } from '../src/waterfall.mjs';
import { normalizeTrace, SCHEMA_VERSION } from '../src/trace.mjs';

const sample = () =>
  normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'layout',
    spans: [
      { stage: 'vad', start_ms: 0, dur_ms: 100 },
      { stage: 'stt', start_ms: 100, dur_ms: 300 },
      { stage: 'llm', start_ms: 400, dur_ms: 500, detail: 'first token' },
      { stage: 'tts', start_ms: 900, dur_ms: 100 },
      { stage: 'playback', start_ms: 1000, dur_ms: 800 },
    ],
    slo: { time_to_first_audio_ms: 1200 },
  });

test('one row per span, in order', () => {
  const layout = layoutWaterfall(sample(), { width: 600 });
  assert.equal(layout.rows.length, 5);
  assert.deepEqual(
    layout.rows.map((row) => row.stage),
    ['vad', 'stt', 'llm', 'tts', 'playback'],
  );
  assert.equal(layout.rows[2].detail, 'first token');
});

test('bars stay inside the plot area', () => {
  const layout = layoutWaterfall(sample(), { width: 600 });
  for (const row of layout.rows) {
    assert.ok(row.x >= layout.plot.x0 - 1e-9, 'bar starts inside the plot');
    assert.ok(row.x + row.w <= layout.plot.x1 + 1e-6, 'bar ends inside the plot');
    assert.ok(row.w >= 2, 'bar is at least the minimum width');
  }
});

test('rows stack downward without overlapping', () => {
  const layout = layoutWaterfall(sample(), { width: 600 });
  for (let index = 1; index < layout.rows.length; index += 1) {
    const previous = layout.rows[index - 1];
    assert.ok(layout.rows[index].y >= previous.y + previous.height);
  }
  assert.ok(layout.height >= layout.rows.at(-1).y + layout.rows.at(-1).height);
});

test('the axis scale covers the widest thing drawn', () => {
  const layout = layoutWaterfall(sample(), { width: 600 });
  assert.ok(layout.max_ms >= 1800);
  assert.ok(layout.rows.at(-1).x + layout.rows.at(-1).w <= layout.plot.x1 + 1e-6);
});

test('the SLO extends the scale so its marker is visible', () => {
  const trace = normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'slo-wide',
    spans: [{ stage: 'tts', start_ms: 0, dur_ms: 400 }],
    slo: { time_to_first_audio_ms: 5000 },
  });
  const layout = layoutWaterfall(trace, { width: 600 });
  assert.equal(layout.max_ms, 5000);
  const slo = layout.markers.find((marker) => marker.kind === 'slo');
  assert.ok(slo);
  assert.ok(Math.abs(slo.x - layout.plot.x1) < 1e-6);
});

test('ticks ascend and stay within the plot', () => {
  const layout = layoutWaterfall(sample(), { width: 600 });
  assert.ok(layout.ticks.length >= 2);
  assert.ok(layout.ticks.length <= 8);
  for (let index = 1; index < layout.ticks.length; index += 1) {
    assert.ok(layout.ticks[index].ms > layout.ticks[index - 1].ms);
  }
  assert.ok(layout.ticks.at(-1).x <= layout.plot.x1 + 1e-6);
});

test('markers include first audio and turn end', () => {
  const layout = layoutWaterfall(sample(), { width: 600 });
  const kinds = layout.markers.map((marker) => marker.kind);
  assert.deepEqual(kinds, ['first_audio', 'turn_end', 'slo']);
});

test('a trace without tts has no first-audio marker', () => {
  const trace = normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'no-tts',
    spans: [{ stage: 'stt', start_ms: 0, dur_ms: 200 }],
  });
  const kinds = layoutWaterfall(trace, { width: 600 }).markers.map((marker) => marker.kind);
  assert.deepEqual(kinds, ['turn_end']);
});

test('an empty or missing trace lays out nothing instead of throwing', () => {
  for (const value of [null, undefined, {}, { spans: [] }]) {
    const layout = layoutWaterfall(value, { width: 600 });
    assert.deepEqual(layout.rows, []);
    assert.deepEqual(layout.ticks, []);
  }
});
