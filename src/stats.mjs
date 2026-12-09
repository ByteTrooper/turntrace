/**
 * Percentiles and per-stage rollups over normalized traces.
 *
 * Pure module. Percentiles use linear interpolation between closest ranks,
 * the same rule as numpy's default, so a number here matches a spreadsheet.
 */

/**
 * @param {number[]} values
 * @param {number} p percentile between 0 and 100
 * @returns {number|null}
 */
export function percentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return null;
  if (!Number.isFinite(p) || p < 0 || p > 100) throw new RangeError('p must be between 0 and 100');
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

/**
 * @param {number[]} values
 */
export function statsOf(values) {
  const empty = { count: 0, min: null, p50: null, p90: null, p95: null, p99: null, max: null };
  if (!Array.isArray(values) || values.length === 0) return empty;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    min: sorted[0],
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1],
  };
}

/**
 * Per-stage p50/p95 of each stage's contribution to the time-to-first-audio
 * window, and each stage's share of the summed p95.
 * A turn with two llm spans counts once per stage, with both spans added.
 * Playback is excluded from the window because the caller has already heard
 * the first frame by then.
 * @param {object[]} traces normalized traces
 */
export function stageRollup(traces) {
  /** @type {Map<string, number[]>} */
  const byStage = new Map();
  for (const trace of traces) {
    for (const [stage, ms] of Object.entries(trace.stage_totals_ttfa ?? {})) {
      if (!byStage.has(stage)) byStage.set(stage, []);
      byStage.get(stage).push(ms);
    }
  }

  const rows = [...byStage.entries()].map(([stage, values]) => ({
    stage,
    count: values.length,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
  }));

  const sumP95 = rows.reduce((total, row) => total + (row.p95 ?? 0), 0);
  for (const row of rows) row.share = sumP95 > 0 ? (row.p95 ?? 0) / sumP95 : 0;

  return rows.sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0));
}

function mostCommon(values) {
  /** @type {Map<number, number>} */
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = null;
  let bestCount = -1;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/**
 * @param {object[]} traces normalized traces
 * @param {{sloMs?: number}} [options] override the SLO limit instead of reading it from the traces
 */
export function summarize(traces, { sloMs } = {}) {
  const list = Array.isArray(traces) ? traces : [];
  const declared = list
    .map((trace) => trace.slo?.time_to_first_audio_ms)
    .filter((value) => typeof value === 'number' && value > 0);
  const limit = Number.isFinite(sloMs) ? sloMs : declared.length > 0 ? mostCommon(declared) : null;

  const ttfaValues = list.map((trace) => trace.first_audio_ms);
  const byStage = stageRollup(list);
  const breaches = limit === null ? 0 : ttfaValues.filter((ms) => ms > limit).length;

  return {
    count: list.length,
    ttfa: statsOf(ttfaValues),
    turn: statsOf(list.map((trace) => trace.turn_end_ms)),
    byStage,
    worstStage: byStage[0] ?? null,
    slo: {
      limit_ms: limit,
      breaches,
      breach_rate: limit !== null && list.length > 0 ? breaches / list.length : null,
    },
  };
}
