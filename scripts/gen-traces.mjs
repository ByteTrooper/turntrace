#!/usr/bin/env node
/**
 * Deterministic synthetic trace generator.
 *
 * The bundled data is generated, never hand-edited, so the repo can never
 * drift from its own numbers. `--check` is the guard CI runs.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

import { SCHEMA_VERSION } from '../src/trace.mjs';

export const DEFAULT_SEED = 20261209;
export const DEFAULT_COUNT = 40;
export const DEFAULT_SLO_MS = 1200;

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const DEFAULT_OUT = join(ROOT, 'data', 'traces.json');

const PROFILES = [
  {
    name: 'english-short',
    label: 'English, short answer',
    gap: [0, 25],
    stages: [
      ['vad', 60, 130],
      ['stt', 170, 320],
      ['llm', 220, 480],
      ['tts', 80, 170],
    ],
  },
  {
    name: 'hindi-code-switch',
    label: 'Hindi code-switch',
    gap: [0, 30],
    stages: [
      ['vad', 80, 150],
      ['stt', 260, 430],
      ['llm', 300, 560],
      ['tts', 110, 210],
    ],
  },
  {
    name: 'tool-call',
    label: 'Tool call, two LLM passes',
    gap: [0, 20],
    stages: [
      ['vad', 70, 140],
      ['stt', 200, 360],
      ['llm', 260, 480],
      ['tool', 140, 300],
      ['llm', 90, 180],
      ['tts', 100, 190],
    ],
  },
  {
    name: 'slow-tts',
    label: 'Slow TTS first byte',
    gap: [0, 30],
    stages: [
      ['vad', 70, 140],
      ['stt', 190, 340],
      ['llm', 240, 460],
      ['tts', 300, 620],
    ],
  },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(rng, [min, max]) {
  return Math.round(min + rng() * (max - min));
}

/**
 * @param {{seed?: number, count?: number, sloMs?: number}} [options]
 */
export function generateBundle({ seed = DEFAULT_SEED, count = DEFAULT_COUNT, sloMs = DEFAULT_SLO_MS } = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error('count must be a positive integer');
  if (!Number.isInteger(seed)) throw new Error('seed must be an integer');

  const rng = mulberry32(seed);
  const traces = [];

  for (let index = 0; index < count; index += 1) {
    const profile = PROFILES[index % PROFILES.length];
    const spans = [];
    let cursor = 0;

    profile.stages.forEach(([stage, min, max], position) => {
      if (position > 0) cursor += between(rng, profile.gap);
      const dur = between(rng, [min, max]);
      spans.push({ stage, start_ms: cursor, dur_ms: dur });
      cursor += dur;
    });

    spans.push({ stage: 'playback', start_ms: cursor, dur_ms: between(rng, [600, 1400]) });

    traces.push({
      schema: SCHEMA_VERSION,
      id: `synthetic-${String(index + 1).padStart(2, '0')}-${profile.name}`,
      label: `${profile.label} #${index + 1}`,
      source: 'synthetic',
      spans,
      slo: { time_to_first_audio_ms: sloMs },
    });
  }

  return {
    bundle: 'turntrace-bundle/v0.1',
    generated_by: 'scripts/gen-traces.mjs',
    seed,
    count,
    traces,
  };
}

export function serializeBundle(bundle) {
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

function parseArgs(argv) {
  const args = { seed: DEFAULT_SEED, count: DEFAULT_COUNT, out: DEFAULT_OUT, check: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--check') args.check = true;
    else if (flag === '--seed') args.seed = Number.parseInt(argv[++i], 10);
    else if (flag === '--count') args.count = Number.parseInt(argv[++i], 10);
    else if (flag === '--out') args.out = argv[++i];
    else if (flag === '--help' || flag === '-h') args.help = true;
    else throw new Error(`unknown flag: ${flag}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`usage: node scripts/gen-traces.mjs [--seed N] [--count N] [--out PATH] [--check]

  --seed   integer seed (default ${DEFAULT_SEED})
  --count  number of turns to generate (default ${DEFAULT_COUNT})
  --out    output path (default data/traces.json)
  --check  exit 1 if the file on disk differs from what the generator produces`);
    return 0;
  }

  const text = serializeBundle(generateBundle({ seed: args.seed, count: args.count }));

  if (args.check) {
    let current = '';
    try {
      current = readFileSync(args.out, 'utf8');
    } catch {
      console.error(`gen-traces: ${args.out} is missing; run npm run traces`);
      return 1;
    }
    if (current !== text) {
      console.error(`gen-traces: ${args.out} is stale; run npm run traces and commit the result`);
      return 1;
    }
    console.log(`gen-traces: ${args.out} matches seed ${args.seed}, ${args.count} turns`);
    return 0;
  }

  writeFileSync(args.out, text);
  console.log(`gen-traces: wrote ${args.count} turns to ${args.out} (seed ${args.seed})`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`gen-traces: ${error.message}`);
    process.exitCode = 1;
  }
}
