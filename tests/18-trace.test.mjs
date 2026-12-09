import test from 'node:test';
import assert from 'node:assert/strict';

import { parseTrace, validateTrace, normalizeTrace, SCHEMA_VERSION } from '../src/trace.mjs';

function base() {
  return {
    schema: SCHEMA_VERSION,
    id: 'turn-1',
    label: 'English, short answer',
    source: 'synthetic',
    spans: [
      { stage: 'vad', start_ms: 0, dur_ms: 100 },
      { stage: 'stt', start_ms: 100, dur_ms: 300 },
      { stage: 'llm', start_ms: 400, dur_ms: 500 },
      { stage: 'tts', start_ms: 900, dur_ms: 100 },
      { stage: 'playback', start_ms: 1000, dur_ms: 800 },
    ],
  };
}

test('a well formed trace validates with no issues', () => {
  const result = validateTrace(base());
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test('the wrong schema version is an error at the schema path', () => {
  const trace = base();
  trace.schema = 'turntrace/v9';
  const result = validateTrace(trace);
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].path, 'trace.schema');
  assert.equal(result.errors[0].code, 'bad_schema');
});

test('a negative duration is reported with the span index in the path', () => {
  const trace = base();
  trace.spans[2].dur_ms = -5;
  const result = validateTrace(trace);
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].path, 'trace.spans[2].dur_ms');
});

test('a missing id is an error', () => {
  const trace = base();
  delete trace.id;
  const result = validateTrace(trace);
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].path, 'trace.id');
});

test('an unknown stage is a warning and still normalizes', () => {
  const trace = base();
  trace.spans.push({ stage: 'codec', start_ms: 1800, dur_ms: 20 });
  const result = validateTrace(trace);
  assert.equal(result.ok, true);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].code, 'unknown_stage');

  const parsed = parseTrace(JSON.stringify(trace));
  assert.equal(parsed.ok, true);
  assert.ok(parsed.trace.stage_totals.codec > 0);
});

test('invalid JSON is reported, never thrown', () => {
  const result = parseTrace('{ not json');
  assert.equal(result.ok, false);
  assert.equal(result.trace, null);
  assert.equal(result.errors[0].code, 'bad_json');
});

test('a non-string input is rejected', () => {
  const result = parseTrace(42);
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'bad_input');
});

test('normalize derives turn end, first audio and no dead time', () => {
  const trace = normalizeTrace(base());
  assert.equal(trace.turn_end_ms, 1800);
  assert.equal(trace.first_audio_ms, 1000);
  assert.equal(trace.sum_ms, 1800);
  assert.equal(trace.gap_ms, 0);
  assert.equal(trace.parallel_ms, 0);
});

test('normalize reports dead time between spans', () => {
  const trace = normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'gap',
    spans: [
      { stage: 'vad', start_ms: 0, dur_ms: 100 },
      { stage: 'stt', start_ms: 150, dur_ms: 300 },
    ],
  });
  assert.equal(trace.turn_end_ms, 450);
  assert.equal(trace.sum_ms, 400);
  assert.equal(trace.gap_ms, 50);
  assert.equal(trace.parallel_ms, 0);
});

test('normalize reports overlap as parallel time', () => {
  const trace = normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'overlap',
    spans: [
      { stage: 'vad', start_ms: 0, dur_ms: 100 },
      { stage: 'stt', start_ms: 50, dur_ms: 200 },
    ],
  });
  assert.equal(trace.turn_end_ms, 250);
  assert.equal(trace.sum_ms, 300);
  assert.equal(trace.parallel_ms, 50);
  assert.equal(trace.gap_ms, 0);
});

test('first audio is the end of the first tts span, not the end of the turn', () => {
  const trace = normalizeTrace(base());
  assert.ok(trace.first_audio_ms < trace.turn_end_ms);
});

test('a trace without a tts span falls back to the turn end', () => {
  const trace = normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'no-tts',
    spans: [{ stage: 'stt', start_ms: 0, dur_ms: 200 }],
  });
  assert.equal(trace.first_audio_ms, 200);
  assert.equal(trace.turn_end_ms, 200);
});

test('stage totals to first audio exclude playback and add up to the pre-audio window', () => {
  const trace = normalizeTrace(base());
  assert.equal(trace.stage_totals_ttfa.playback, undefined);
  const sum = Object.values(trace.stage_totals_ttfa).reduce((total, ms) => total + ms, 0);
  assert.equal(sum, trace.first_audio_ms);
  assert.equal(trace.stage_totals.playback, 800);
});

test('spans are sorted by start time', () => {
  const trace = normalizeTrace({
    schema: SCHEMA_VERSION,
    id: 'unsorted',
    spans: [
      { stage: 'llm', start_ms: 400, dur_ms: 100 },
      { stage: 'vad', start_ms: 0, dur_ms: 100 },
    ],
  });
  assert.deepEqual(
    trace.spans.map((span) => span.stage),
    ['vad', 'llm'],
  );
});

test('a non-object trace is rejected', () => {
  assert.equal(validateTrace(null).ok, false);
  assert.equal(validateTrace([]).ok, false);
  assert.equal(validateTrace('trace').ok, false);
});
