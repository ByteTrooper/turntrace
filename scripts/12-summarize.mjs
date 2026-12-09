#!/usr/bin/env node
/**
 * Print the p50/p95 table for one or more trace files.
 *
 *   node scripts/summarize.mjs                  # the bundled data
 *   node scripts/summarize.mjs my-turn.json     # your own file
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTrace } from '../src/trace.mjs';
import { summarize } from '../src/stats.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DEFAULT_FILE = join(ROOT, 'data', 'traces.json');

function loadTraces(file) {
  const text = readFileSync(file, 'utf8');
  const parsed = JSON.parse(text);
  const raw = Array.isArray(parsed) ? parsed : Array.isArray(parsed.traces) ? parsed.traces : [parsed];
  const traces = [];
  const problems = [];

  for (const item of raw) {
    const result = parseTrace(JSON.stringify(item), { path: item?.id ?? file });
    if (result.ok) traces.push(result.trace);
    else problems.push(...result.errors);
  }

  return { traces, problems };
}

const pad = (value, width) => String(value).padEnd(width);
const right = (value, width) => String(value).padStart(width);
const ms = (value) => (typeof value === 'number' ? String(Math.round(value)) : '-');

function report(files) {
  let traces = [];
  let problems = [];

  for (const file of files) {
    const loaded = loadTraces(file);
    traces = traces.concat(loaded.traces);
    problems = problems.concat(loaded.problems);
  }

  if (problems.length > 0) {
    console.error(`${problems.length} problem(s) found:`);
    for (const problem of problems.slice(0, 10)) console.error(`  ${problem.path}: ${problem.message}`);
    return 1;
  }

  const summary = summarize(traces);
  console.log(`turntrace report, ${summary.count} turn(s) from ${files.join(', ')}`);
  console.log('');
  console.log(
    `  time to first audio   p50 ${right(ms(summary.ttfa.p50), 6)} ms   p90 ${right(ms(summary.ttfa.p90), 6)} ms   p95 ${right(ms(summary.ttfa.p95), 6)} ms   max ${right(ms(summary.ttfa.max), 6)} ms`,
  );
  console.log(
    `  full turn             p50 ${right(ms(summary.turn.p50), 6)} ms   p95 ${right(ms(summary.turn.p95), 6)} ms   max ${right(ms(summary.turn.max), 6)} ms`,
  );
  console.log('');
  console.log(`  ${pad('stage', 10)}${right('turns', 7)}${right('p50', 9)}${right('p95', 9)}${right('share', 9)}`);
  for (const row of summary.byStage) {
    const share = `${Math.round(row.share * 100)}%`;
    console.log(`  ${pad(row.stage, 10)}${right(row.count, 7)}${right(ms(row.p50), 9)}${right(ms(row.p95), 9)}${right(share, 9)}`);
  }
  console.log('');
  if (summary.slo.limit_ms === null) {
    console.log('  no SLO declared in these traces');
  } else {
    const rate = summary.slo.breach_rate === null ? '-' : `${(summary.slo.breach_rate * 100).toFixed(1)}%`;
    console.log(`  SLO ${summary.slo.limit_ms} ms: ${summary.slo.breaches} of ${summary.count} turns breach (${rate})`);
  }
  return 0;
}

const files = process.argv.slice(2);
process.exitCode = report(files.length > 0 ? files : [DEFAULT_FILE]);
