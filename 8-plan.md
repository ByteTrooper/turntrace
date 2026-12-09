# Build plan

Goal: a working, judged submission for the GeeksforGeeks x OpenAI **Build with Codex** challenge by **Saturday January 9, 2027**, built solo alongside a full-time job.

Deadline basis: the challenge window is one month from the December 9, 2026 workshop. Submission form: https://docs.google.com/forms/d/e/1FAIpQLScmhNGybHj5MBDIqfYy_u_bZWBR7xec9_VbiInaSVbRYESVjg/viewform

## What is being judged

From the official challenge page, the score breaks down as:

| Criterion | Weight | What it means for this repo |
| --- | --- | --- |
| Lifecycle coverage and depth | 30 | All eight stages present and real, with artifacts per stage, not a token mention |
| Codex capability use and fit | 25 | Codex used where it is genuinely good: tests, refactors, docs, review, automation |
| Model and reasoning-effort discipline | 20 | A stated policy (see `AGENTS.md`) and evidence of following it per task |
| Working result and engineering craft | 15 | The live URL works, the numbers are right, the code is small and readable |
| Problem worth solving and originality | 10 | A real measurement problem, a format nobody else ships |

The evidence pack (`docs/evidence/README.md`) is the thing that makes stages 1, 5, 6 and 8 visible. It is not paperwork to do at the end; it is filled in as each stage happens.

## The eight stages

### 1. Understand
- Problem: voice teams cannot compare latency across systems because every stack logs a turn differently, so the p95 conversation has no shared language.
- Who has it: anyone running a realtime voice agent on PSTN, WebRTC or WhatsApp, and anyone evaluating STT/LLM/TTS vendors.
- Evidence gathered: existing tools either do full distributed tracing (heavy, needs a backend) or nothing. Nothing in between takes a single exported JSON file and answers "which stage owns my p95".
- Artifact: this section, the problem statement in `README.md`, and a short note in `docs/evidence/` on how the problem was framed.
- Done when: a stranger can read `README.md` and say what the tool answers without opening the code.

### 2. Plan
- Schema v0.1 frozen in `docs/trace-schema.md`: spans with `stage`, `start_ms`, `dur_ms`, optional `detail`; derived `first_audio_ms`, `turn_end_ms`, `gap_ms`, `parallel_ms`.
- Acceptance criteria per feature, tracked as issues with the `stage:` label.
- Artifacts: `plan.md`, `AGENTS.md`, issue list, this week-by-week table.
- Done when: every remaining week has a scoped issue list and nothing in the backlog is bigger than a day.

### 3. Build
- v0.1 (shipped in the scaffold): validator with path-level errors, normalization, percentiles, per-stage rollups, SLO breach rate, waterfall geometry, viewer with list and waterfall, seeded trace generator, CLI report.
- v0.2: drag-and-drop multiple files, compare mode (two turns side by side), share-link that encodes a trace in the URL hash, per-stage budget sliders ("if STT drops 80 ms, does p95 clear the SLO").
- v0.3: importers for common log shapes (a documented mapping from a flat `{stt_ms, llm_ms, tts_ms}` object), and a schema `v0.2` only if a real importer needs it.
- Done when: the live URL does everything the README claims, with no console errors.

### 4. Test
- `node --test` over the pure modules: percentile maths against known values, validator error paths, normalization edge cases (overlap, gap, missing TTS), waterfall geometry bounds, and a data test that every bundled trace validates.
- Determinism guard: `node scripts/gen-traces.mjs --check` in CI, so the committed data can never drift from the generator.
- Later: property-style tests on the percentile function (p0, p100, monotonicity), a fuzz test that random malformed JSON never throws, and a golden-file test for the CLI table.
- Done when: coverage of `src/` is meaningful by behaviour, and CI is green on `main`.

### 5. Review
- Every change lands as a PR, reviewed by a fresh Codex session (`@codex review`) before merge, with the review comment linked in the evidence pack.
- A short review checklist in `.github/pull_request_template.md`.
- Done when: at least eight merged PRs carry a review comment, and at least one review found a real bug that got a follow-up commit.

### 6. Document
- `README.md` (what, why, run it), `docs/trace-schema.md` (the format), `AGENTS.md` (how agents work here), this plan.
- Later: a 60-second screen recording in the README, a `CHANGELOG.md`, a short "how to read a waterfall" section, and one dev.to post that links the repo.
- Done when: a judge can go from the repo to a working demo without asking anything.

### 7. Ship
- GitHub Pages from `main` root: https://bytetrooper.github.io/turntrace/
- A tagged release `v0.1.0` with runnable instructions (`npm start`, no install) and the demo link in the release notes.
- Done when: the URL loads on a phone, the page renders with the bundled data, and the release notes are accurate.

### 8. Automate
- `.github/workflows/ci.yml`: tests plus the determinism guard on every push and PR.
- `.github/workflows/bench-weekly.yml`: a scheduled weekly run that generates 400 traces with a run-derived seed, prints the p50/p95 table, and uploads the report as an artifact.
- Later: a Codex scheduled task that opens a weekly "latency drift" issue when the p95 of the generated benchmark moves more than 5 percent, and a repo skill (`.codex/skills/`) that teaches Codex the trace schema so it stops re-reading the spec.
- Done when: two workflows have run green on their own schedule and the evidence pack shows their runs.

## Week by week to January 9, 2027

Assumes a full-time job: about an hour on weekdays, four to five hours on weekend days, with Monday and Thursday evenings already booked.

| Week | Dates | Focus | Concrete output |
| --- | --- | --- | --- |
| 1 | Thu Dec 10 to Sun Dec 13 | Understand, Plan, Ship v0.1 | Scaffold merged, Pages live, schema v0.1 spec reviewed, issues filed for v0.2, first evidence entries |
| 2 | Mon Dec 14 to Sun Dec 20 | Build v0.2 part 1 | Multi-file drop, compare mode, budget sliders; tests for each; two reviewed PRs |
| 3 | Mon Dec 21 to Sun Dec 27 | Build v0.2 part 2, Test hardening | Share-link, importer for flat log objects, property and fuzz tests, CI green |
| 4 | Mon Dec 28 to Sun Jan 3 | Review, Document, Ship | `@codex review` on every PR of the month, README with recording, CHANGELOG, tagged `v0.1.0` release |
| 5 | Mon Jan 4 to Sat Jan 9 | Automate, submit | Scheduled bench workflow observed once, evidence pack complete, submission form filled and sent by Jan 9 |

Buffer rule: if a week slips, cut a v0.3 feature, never the Test or Document stage. Those carry 45 of the 100 points.

## Evidence pack

`docs/evidence/README.md` holds one row per unit of work: stage, date, what Codex did, model and reasoning effort, the PR or commit, and what the human decided or fixed by hand. Fill it as you go. The pack is what turns a working repo into a scored submission.

## Submission checklist

- [ ] Public GitHub repo, `main` up to date, real commit history spread across the month
- [ ] `AGENTS.md` present and followed
- [ ] Tests in the repo and green in CI
- [ ] Live URL loads and works
- [ ] Codex evidence pack complete
- [ ] No employer code, no customer data, no credentials anywhere in history
- [ ] Form submitted before the one-month window closes (target Jan 9, 2027)
