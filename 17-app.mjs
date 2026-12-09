/**
 * The browser app: load traces, list them, draw one waterfall, show the
 * p50/p95 across everything loaded. All maths lives in src/; this file only
 * touches the DOM.
 */

import { parseTrace } from './src/trace.mjs';
import { summarize } from './src/stats.mjs';
import { layoutWaterfall } from './src/waterfall.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

const STAGE_COLOR = {
  vad: '#7c8cff',
  stt: '#3fb8af',
  llm: '#f2a33c',
  tool: '#e2607b',
  tts: '#8f6df2',
  network: '#6b7a8f',
  playback: '#4a5568',
  other: '#8892a0',
};

const state = { traces: [], selected: 0 };

const $ = (id) => document.getElementById(id);
const colorOf = (stage) => STAGE_COLOR[stage] ?? STAGE_COLOR.other;
const fmtMs = (ms) => (typeof ms === 'number' && Number.isFinite(ms) ? `${Math.round(ms).toLocaleString()} ms` : '-');

function setNotice(message, tone = '') {
  const node = $('notice');
  if (!node) return;
  node.textContent = message ?? '';
  node.hidden = !message;
  node.className = `notice ${tone}`.trim();
}

function ingest(text, origin) {
  const result = parseTrace(text, { path: origin });
  if (!result.ok) {
    const first = result.errors[0];
    setNotice(`${origin}: ${first.path} ${first.message}`, 'bad');
    return false;
  }
  state.traces.push(result.trace);
  state.selected = state.traces.length - 1;
  const warnings = result.warnings.length;
  setNotice(warnings > 0 ? `${origin} loaded with ${warnings} warning(s)` : `${origin} loaded`);
  return true;
}

function card(label, value, hint) {
  const node = document.createElement('div');
  node.className = 'card';
  const labelNode = document.createElement('span');
  labelNode.className = 'card-label';
  labelNode.textContent = label;
  const valueNode = document.createElement('strong');
  valueNode.className = 'card-value';
  valueNode.textContent = value;
  node.append(labelNode, valueNode);
  if (hint) {
    const hintNode = document.createElement('span');
    hintNode.className = 'card-hint';
    hintNode.textContent = hint;
    node.append(hintNode);
  }
  return node;
}

function renderSummary() {
  const host = $('summary');
  if (!host) return;
  host.replaceChildren();
  if (state.traces.length === 0) return;

  const summary = summarize(state.traces);
  const worst = summary.worstStage;
  const slo = summary.slo;

  host.append(
    card('Turns loaded', String(summary.count), 'bundled sample plus your files'),
    card('First audio p50', fmtMs(summary.ttfa.p50), `p95 ${fmtMs(summary.ttfa.p95)}`),
    card('Full turn p95', fmtMs(summary.turn.p95), `p50 ${fmtMs(summary.turn.p50)}`),
    card(
      'Biggest stage',
      worst ? worst.stage : '-',
      worst ? `${fmtMs(worst.p95)} at p95, ${Math.round(worst.share * 100)}% of first audio` : '',
    ),
    card(
      'Over budget',
      slo.limit_ms === null ? 'no SLO' : `${slo.breaches} of ${summary.count}`,
      slo.limit_ms === null
        ? 'add slo.time_to_first_audio_ms'
        : `${Math.round((slo.breach_rate ?? 0) * 100)}% over a ${Math.round(slo.limit_ms)} ms budget`,
    ),
  );
}

function renderList() {
  const host = $('trace-list');
  if (!host) return;
  host.replaceChildren();

  state.traces.forEach((trace, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-current', String(index === state.selected));
    button.addEventListener('click', () => {
      state.selected = index;
      renderList();
      renderDetail();
    });

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = trace.label;

    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.textContent = `${fmtMs(trace.first_audio_ms)} to first audio`;

    button.append(name, sub);
    item.append(button);
    host.append(item);
  });
}

function svgEl(name, attrs = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function buildWaterfall(trace, width) {
  const layout = layoutWaterfall(trace, { width });
  const svg = svgEl('svg', {
    class: 'waterfall',
    viewBox: `0 0 ${layout.width} ${layout.height}`,
    role: 'img',
    'aria-label': `Waterfall for ${trace.label}`,
  });

  for (const tick of layout.ticks) {
    svg.append(
      svgEl('line', {
        x1: tick.x,
        x2: tick.x,
        y1: 16,
        y2: layout.height - 2,
        stroke: '#263140',
        'stroke-width': 1,
      }),
    );
    const label = svgEl('text', { x: tick.x, y: 11, fill: '#8b98a9', 'font-size': 10, 'text-anchor': 'middle' });
    label.textContent = tick.label;
    svg.append(label);
  }

  for (const marker of layout.markers) {
    const color = marker.kind === 'slo' ? '#e2607b' : marker.kind === 'first_audio' ? '#3fb8af' : '#8b98a9';
    svg.append(
      svgEl('line', {
        x1: marker.x,
        x2: marker.x,
        y1: 16,
        y2: layout.height - 14,
        stroke: color,
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
        opacity: marker.kind === 'turn_end' ? 0.5 : 0.9,
      }),
    );
    const label = svgEl('text', {
      x: marker.kind === 'slo' ? marker.x - 4 : marker.x + 4,
      y: layout.height - 3,
      fill: color,
      'font-size': 10,
      'text-anchor': marker.kind === 'slo' ? 'end' : 'start',
    });
    label.textContent = marker.label;
    svg.append(label);
  }

  for (const row of layout.rows) {
    const name = svgEl('text', { x: 0, y: row.y + row.height * 0.68, fill: '#e6edf3', 'font-size': 11 });
    name.textContent = row.detail ? `${row.stage} (${row.detail})` : row.stage;
    svg.append(name);

    const rect = svgEl('rect', {
      x: row.x,
      y: row.y,
      width: row.w,
      height: row.height,
      rx: 3,
      fill: colorOf(row.stage),
    });
    const title = svgEl('title');
    title.textContent = `${row.stage}: ${Math.round(row.dur_ms)} ms, from ${Math.round(row.start_ms)} ms`;
    rect.append(title);
    svg.append(rect);

    const value = svgEl('text', { x: row.x + row.w + 6, y: row.y + row.height * 0.68, fill: '#8b98a9', 'font-size': 10 });
    value.textContent = String(Math.round(row.dur_ms));
    if (row.x + row.w + 44 > layout.width) {
      value.setAttribute('x', row.x + row.w - 6);
      value.setAttribute('text-anchor', 'end');
      value.setAttribute('fill', '#0d1117');
    }
    svg.append(value);
  }

  return svg;
}

function buildStageTable(trace) {
  const table = document.createElement('table');
  table.className = 'stages';

  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  const columns = [
    ['Stage', ''],
    ['To first audio', 'num'],
    ['Share', 'num'],
    ['Full turn', 'num'],
  ];
  for (const [text, align] of columns) {
    const cell = document.createElement('th');
    cell.textContent = text;
    if (align) cell.className = align;
    headRow.append(cell);
  }
  head.append(headRow);
  table.append(head);

  const ttfa = trace.stage_totals_ttfa ?? {};
  const totals = trace.stage_totals ?? {};
  const ttfaTotal = Object.values(ttfa).reduce((sum, ms) => sum + ms, 0) || 1;
  const stages = [...new Set([...Object.keys(ttfa), ...Object.keys(totals)])].sort(
    (a, b) => (ttfa[b] ?? 0) - (ttfa[a] ?? 0),
  );

  const body = document.createElement('tbody');
  for (const stage of stages) {
    const row = document.createElement('tr');

    const name = document.createElement('td');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = colorOf(stage);
    name.append(swatch, document.createTextNode(stage));

    const toFirstAudio = document.createElement('td');
    toFirstAudio.className = 'num';
    toFirstAudio.textContent = fmtMs(ttfa[stage] ?? 0);

    const share = document.createElement('td');
    share.className = 'num';
    share.textContent = `${Math.round(((ttfa[stage] ?? 0) / ttfaTotal) * 100)}%`;

    const full = document.createElement('td');
    full.className = 'num';
    full.textContent = fmtMs(totals[stage] ?? 0);

    row.append(name, toFirstAudio, share, full);
    body.append(row);
  }
  table.append(body);
  return table;
}

function renderDetail() {
  const host = $('detail');
  if (!host) return;
  host.replaceChildren();

  const trace = state.traces[state.selected];
  if (!trace) {
    const empty = document.createElement('p');
    empty.className = 'notice';
    empty.textContent = 'No trace loaded yet.';
    host.append(empty);
    return;
  }

  const head = document.createElement('div');
  head.className = 'detail-head';
  const title = document.createElement('h2');
  title.textContent = trace.label;
  const meta = document.createElement('p');
  meta.className = 'meta';
  const parts = [
    trace.id,
    trace.source,
    `first audio ${fmtMs(trace.first_audio_ms)}`,
    `turn ${fmtMs(trace.turn_end_ms)}`,
  ];
  if (trace.gap_ms > 0) parts.push(`${fmtMs(trace.gap_ms)} dead time`);
  if (trace.parallel_ms > 0) parts.push(`${fmtMs(trace.parallel_ms)} overlapped`);
  meta.textContent = parts.join('  ·  ');
  head.append(title, meta);

  const width = Math.max(360, Math.min(980, host.clientWidth || 760));
  host.append(head, buildWaterfall(trace, width), buildStageTable(trace));
}

function render() {
  renderSummary();
  renderList();
  renderDetail();
}

function debounce(fn, wait) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

function wireInput() {
  const input = $('file-input');
  const zone = $('drop-zone');

  input?.addEventListener('change', async () => {
    for (const file of input.files ?? []) {
      ingest(await file.text(), file.name);
    }
    input.value = '';
    render();
  });

  if (zone) {
    for (const type of ['dragenter', 'dragover']) {
      zone.addEventListener(type, (event) => {
        event.preventDefault();
        zone.classList.add('over');
      });
    }
    for (const type of ['dragleave', 'drop']) {
      zone.addEventListener(type, (event) => {
        event.preventDefault();
        zone.classList.remove('over');
      });
    }
    zone.addEventListener('drop', async (event) => {
      const files = event.dataTransfer?.files ?? [];
      for (const file of files) {
        ingest(await file.text(), file.name);
      }
      render();
    });
  }

  window.addEventListener('resize', debounce(renderDetail, 200));
}

async function boot() {
  try {
    const response = await fetch('./data/traces.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bundle = await response.json();
    const raw = Array.isArray(bundle?.traces) ? bundle.traces : [];
    let failed = 0;
    for (const item of raw) {
      const result = parseTrace(JSON.stringify(item), { path: item?.id ?? 'bundle' });
      if (result.ok) state.traces.push(result.trace);
      else failed += 1;
    }
    if (failed > 0) setNotice(`${failed} bundled trace(s) failed validation`, 'bad');
    else if (raw.length > 0) setNotice(`loaded ${raw.length} bundled turns`);
  } catch (error) {
    setNotice(`could not load ./data/traces.json (${error.message}). Run npm start and open http://localhost:4173`, 'bad');
  }

  wireInput();
  render();
}

boot();
