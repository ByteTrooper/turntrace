/**
 * Pure geometry for the waterfall chart. No DOM: it returns numbers and the
 * renderer turns them into SVG, which is what makes the layout testable.
 */

const TICK_STEPS = [25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000];
const MAX_TICKS = 7;

function formatTick(ms) {
  if (ms >= 1000) {
    const seconds = ms / 1000;
    return Number.isInteger(seconds) ? `${seconds}s` : `${seconds.toFixed(1)}s`;
  }
  return `${Math.round(ms)}`;
}

/**
 * @param {object} trace normalized trace
 * @param {{width?: number, rowHeight?: number, rowGap?: number, labelWidth?: number, paddingRight?: number, axisHeight?: number, minBarWidth?: number}} [options]
 */
export function layoutWaterfall(trace, options = {}) {
  const {
    width = 760,
    rowHeight = 24,
    rowGap = 6,
    labelWidth = 108,
    paddingRight = 16,
    axisHeight = 26,
    minBarWidth = 2,
  } = options;

  const plotWidth = Math.max(1, width - labelWidth - paddingRight);
  const empty = {
    width,
    height: axisHeight,
    labelWidth,
    plot: { x0: labelWidth, x1: labelWidth + plotWidth, width: plotWidth },
    max_ms: 1,
    rows: [],
    ticks: [],
    markers: [],
  };

  if (!trace || !Array.isArray(trace.spans) || trace.spans.length === 0) return empty;

  const limit = typeof trace.slo?.time_to_first_audio_ms === 'number' ? trace.slo.time_to_first_audio_ms : 0;
  const maxMs = Math.max(trace.turn_end_ms, trace.first_audio_ms, limit, 1);
  const scale = plotWidth / maxMs;
  const xOf = (ms) => labelWidth + ms * scale;

  const rows = trace.spans.map((span, index) => ({
    stage: span.stage,
    detail: span.detail ?? '',
    start_ms: span.start_ms,
    end_ms: span.end_ms,
    dur_ms: span.dur_ms,
    x: xOf(span.start_ms),
    y: axisHeight + index * (rowHeight + rowGap),
    w: Math.max(minBarWidth, span.dur_ms * scale),
    height: rowHeight,
  }));

  const height = axisHeight + rows.length * (rowHeight + rowGap);

  const step = TICK_STEPS.find((candidate) => maxMs / candidate <= MAX_TICKS) ?? TICK_STEPS.at(-1);
  const ticks = [];
  for (let ms = 0; ms <= maxMs + 0.5; ms += step) {
    ticks.push({ ms, x: xOf(ms), label: formatTick(ms) });
  }

  const markers = [];
  const hasAudio = trace.spans.some((span) => span.stage === 'tts');
  if (hasAudio) {
    markers.push({ kind: 'first_audio', ms: trace.first_audio_ms, x: xOf(trace.first_audio_ms), label: 'first audio' });
  }
  markers.push({ kind: 'turn_end', ms: trace.turn_end_ms, x: xOf(trace.turn_end_ms), label: 'turn end' });
  if (limit > 0) {
    markers.push({ kind: 'slo', ms: limit, x: xOf(limit), label: `SLO ${Math.round(limit)} ms` });
  }

  return {
    width,
    height,
    labelWidth,
    plot: { x0: labelWidth, x1: labelWidth + plotWidth, width: plotWidth },
    max_ms: maxMs,
    rows,
    ticks,
    markers,
  };
}
