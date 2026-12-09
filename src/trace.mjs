/**
 * turntrace/v0.1: parsing, validation and normalization of one voice-agent turn.
 *
 * Pure module. No DOM, no network, no filesystem, so it runs unchanged in the
 * browser and under `node --test`.
 */

export const SCHEMA_VERSION = 'turntrace/v0.1';

export const KNOWN_STAGES = Object.freeze([
  'vad',
  'stt',
  'llm',
  'tool',
  'tts',
  'network',
  'playback',
  'other',
]);

/** Stages whose end marks the first audio frame. */
const AUDIO_STAGES = new Set(['tts']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

function issue(path, code, message) {
  return { path, code, message };
}

/**
 * Validate a parsed trace object.
 * @param {unknown} value
 * @param {{path?: string}} [options]
 * @returns {{ok: boolean, errors: Array<{path: string, code: string, message: string}>, warnings: Array<{path: string, code: string, message: string}>}}
 */
export function validateTrace(value, { path = 'trace' } = {}) {
  const errors = [];
  const warnings = [];

  if (!isObject(value)) {
    errors.push(issue(path, 'not_object', 'a trace must be a JSON object'));
    return { ok: false, errors, warnings };
  }

  if (value.schema !== SCHEMA_VERSION) {
    errors.push(issue(`${path}.schema`, 'bad_schema', `schema must be "${SCHEMA_VERSION}"`));
  }

  if (typeof value.id !== 'string' || value.id.trim() === '') {
    errors.push(issue(`${path}.id`, 'bad_id', 'id must be a non-empty string'));
  }

  for (const key of ['label', 'source', 'recorded_at']) {
    if (value[key] !== undefined && typeof value[key] !== 'string') {
      errors.push(issue(`${path}.${key}`, 'bad_type', `${key} must be a string when present`));
    }
  }

  if (!Array.isArray(value.spans) || value.spans.length === 0) {
    errors.push(issue(`${path}.spans`, 'bad_spans', 'spans must be a non-empty array'));
  } else {
    value.spans.forEach((span, index) => {
      const at = `${path}.spans[${index}]`;
      if (!isObject(span)) {
        errors.push(issue(at, 'not_object', 'each span must be an object'));
        return;
      }
      if (typeof span.stage !== 'string' || span.stage.trim() === '') {
        errors.push(issue(`${at}.stage`, 'bad_stage', 'stage must be a non-empty string'));
      } else if (!KNOWN_STAGES.includes(span.stage)) {
        warnings.push(
          issue(`${at}.stage`, 'unknown_stage', `unknown stage "${span.stage}"; it will still be drawn`),
        );
      }
      if (!isFiniteNumber(span.start_ms)) {
        errors.push(issue(`${at}.start_ms`, 'bad_start', 'start_ms must be a finite number'));
      } else if (span.start_ms < 0) {
        errors.push(issue(`${at}.start_ms`, 'negative_start', 'start_ms must be >= 0'));
      }
      if (!isFiniteNumber(span.dur_ms)) {
        errors.push(issue(`${at}.dur_ms`, 'bad_duration', 'dur_ms must be a finite number'));
      } else if (span.dur_ms <= 0) {
        errors.push(issue(`${at}.dur_ms`, 'bad_duration', 'dur_ms must be > 0'));
      }
      if (span.detail !== undefined && typeof span.detail !== 'string') {
        errors.push(issue(`${at}.detail`, 'bad_detail', 'detail must be a string when present'));
      }
    });
  }

  if (value.slo !== undefined) {
    if (!isObject(value.slo)) {
      errors.push(issue(`${path}.slo`, 'bad_slo', 'slo must be an object when present'));
    } else if (value.slo.time_to_first_audio_ms !== undefined) {
      const limit = value.slo.time_to_first_audio_ms;
      if (!isFiniteNumber(limit) || limit <= 0) {
        errors.push(
          issue(
            `${path}.slo.time_to_first_audio_ms`,
            'bad_slo',
            'time_to_first_audio_ms must be a positive number',
          ),
        );
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Parse a JSON string, validate it and normalize it.
 * @param {string} text
 * @param {{path?: string}} [options]
 * @returns {{ok: boolean, trace: object|null, errors: Array<object>, warnings: Array<object>}}
 */
export function parseTrace(text, options = {}) {
  const path = options.path ?? 'trace';
  if (typeof text !== 'string') {
    return {
      ok: false,
      trace: null,
      errors: [issue(path, 'bad_input', 'trace input must be a JSON string')],
      warnings: [],
    };
  }

  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      trace: null,
      errors: [issue(path, 'bad_json', `not valid JSON: ${error.message}`)],
      warnings: [],
    };
  }

  const result = validateTrace(value, { path });
  if (!result.ok) return { ok: false, trace: null, errors: result.errors, warnings: result.warnings };
  return { ok: true, trace: normalizeTrace(value), errors: [], warnings: result.warnings };
}

/**
 * Derive the values every consumer would otherwise compute differently.
 * Expects an already-validated trace.
 */
export function normalizeTrace(trace) {
  const spans = trace.spans
    .map((span, index) => ({
      stage: span.stage,
      start_ms: span.start_ms,
      dur_ms: span.dur_ms,
      detail: span.detail ?? '',
      index,
      end_ms: span.start_ms + span.dur_ms,
    }))
    .sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms || a.index - b.index);

  const turnEndMs = spans.reduce((max, span) => Math.max(max, span.end_ms), 0);
  const sumMs = spans.reduce((total, span) => total + span.dur_ms, 0);
  const audioEnds = spans.filter((span) => AUDIO_STAGES.has(span.stage)).map((span) => span.end_ms);
  const firstAudioMs = audioEnds.length > 0 ? Math.min(...audioEnds) : turnEndMs;

  /** @type {Record<string, number>} */
  const stageTotals = {};
  for (const span of spans) {
    stageTotals[span.stage] = (stageTotals[span.stage] ?? 0) + span.dur_ms;
  }

  // How much of the time-to-first-audio window each stage actually occupies.
  // A span that runs past the first audio frame only contributes the part
  // before it, so the shares add up to the pre-audio window and playback, which
  // happens after the caller hears anything, cannot dominate the breakdown.
  /** @type {Record<string, number>} */
  const stageTotalsTtfa = {};
  for (const span of spans) {
    const overlap = Math.max(0, Math.min(span.end_ms, firstAudioMs) - span.start_ms);
    if (overlap > 0) stageTotalsTtfa[span.stage] = (stageTotalsTtfa[span.stage] ?? 0) + overlap;
  }

  return {
    schema: trace.schema,
    id: trace.id,
    label: trace.label ?? trace.id,
    source: trace.source ?? 'unknown',
    recorded_at: trace.recorded_at ?? null,
    slo: trace.slo ?? {},
    spans,
    turn_end_ms: turnEndMs,
    sum_ms: sumMs,
    first_audio_ms: firstAudioMs,
    gap_ms: Math.max(0, turnEndMs - sumMs),
    parallel_ms: Math.max(0, sumMs - turnEndMs),
    stage_totals: stageTotals,
    stage_totals_ttfa: stageTotalsTtfa,
  };
}
