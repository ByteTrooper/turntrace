# AGENTS.md

How Codex should work in this repository. Read this before changing anything. It is the contract between the human maintainer and the agent.

## The product in one line

`turntrace` reads a JSON trace of one voice-agent turn, draws a waterfall, and reports p50/p95 per stage so a team can see which stage owns its latency.

## Non-negotiables

1. **Zero runtime dependencies.** No npm packages, no frameworks, no CDN scripts. `package.json` has no `dependencies` field, and that stays true. Open an issue before proposing a dependency.
2. **No build step.** The browser loads `app.mjs` and `src/*.mjs` as native ES modules. GitHub Pages serves the repo root as-is. If a change needs a bundler, the change is wrong.
3. **No secrets, no runtime network calls, no telemetry.** No API keys, tokens, cookies or analytics. The only fetch in the app is for `./data/traces.json`.
4. **Synthetic data only.** Never commit a real call recording, transcript, phone number, customer name or any trace taken from a production system. All bundled traces come from `scripts/gen-traces.mjs`.
5. **Nothing from an employer codebase.** No copied internal code, config, schema or dataset. This repo is original work, MIT licensed.
6. **`src/` stays pure.** No DOM, no `window`, no `document`, no `fetch`, no `node:fs` in `src/`. Pure functions only, so they run in both the browser and `node --test`. DOM lives in `app.mjs`, file and process access lives in `scripts/`.
7. **Every behaviour change ships with a test.** A PR that changes logic in `src/` without a test in `tests/` is not done.
8. **Keep it small.** Prefer one clear function over a framework. If a feature cannot be explained in one sentence in the README, cut it.

## Repo map

| Path | Owns |
| --- | --- |
| `src/trace.mjs` | Schema version, stage names, `validateTrace`, `parseTrace`, `normalizeTrace` |
| `src/stats.mjs` | `percentile`, `summarize` (p50/p95/p99, per-stage shares, SLO breaches) |
| `src/waterfall.mjs` | `layoutWaterfall`: pure geometry for rows, ticks, markers |
| `app.mjs` | Browser entry: fetch data, render list, waterfall, cards, file drop |
| `index.html`, `assets/app.css` | Page shell and styling. No logic in HTML. |
| `scripts/gen-traces.mjs` | Seeded generator; `--check` verifies the committed data matches |
| `scripts/summarize.mjs` | CLI report, used by CI and by humans |
| `scripts/serve.mjs` | Static server on port 4173 |
| `docs/trace-schema.md` | The format spec. Change it in the same PR as the schema change. |
| `docs/evidence/README.md` | The Codex evidence pack. Append an entry for each stage you work in. |
| `plan.md` | The eight-stage plan and the week-by-week schedule. Pick work from here. |

## Commands

```bash
npm test                              # full suite (node --test)
node --test tests/stats.test.mjs      # one file
npm start                             # http://localhost:4173
node scripts/gen-traces.mjs           # rewrite data/traces.json (seed 20261209)
node scripts/gen-traces.mjs --check   # exit 1 if data/traces.json is stale
node scripts/summarize.mjs            # p50/p95 table for the bundled traces
node scripts/summarize.mjs path.json  # same, for your own file
```

## Model and reasoning-effort policy

The challenge scores model choice and reasoning-effort discipline, and so does good engineering: do not pay for deep reasoning on a rename. Pick the model from the task, and say what you picked in the PR body on the line `Codex: <model> / <effort>`.

| Task | Model | Reasoning effort | Why |
| --- | --- | --- | --- |
| Schema change, stats maths, anything that alters what the numbers mean | strongest available reasoning model | high | A wrong percentile or a silently changed field is a wrong answer, not a bug |
| New feature inside one existing module, refactor of a pure function | same model | medium | Real design choices, contained blast radius |
| Writing or extending tests for behaviour that already exists | same model | medium | Tests are the spec; sloppy tests hide regressions |
| Docs, README, comments, commit messages, changelog, renames | fast/cheap model | low | Mechanical, cheap to review |
| Bulk formatting, moving files, updating the trace fixture count | fast/cheap model | low | No judgement needed |
| Reviewing a PR for correctness | strongest model, fresh session | high | Reviewing your own work in the same session is worthless |

Rules that go with the table:

- **Plan before you type** on any change touching `src/trace.mjs` or `src/stats.mjs`. Write the intended behaviour and the failing test in the PR body first.
- **Never use a high-effort model for a mechanical change** just because it is available. Say why if you do.
- **One stage at a time.** Do not mix a Build change, a Document change and an Automate change in one PR.
- If a task turns out harder than the table assumed, stop, say so, and re-plan instead of pushing through on the wrong effort.

## The loop for every task

1. Read `plan.md` and pick one unchecked item. If the item is not there, add it there first.
2. Write the failing test (or the doc outline) before the implementation.
3. Implement in the smallest file that owns the behaviour.
4. Run `npm test` and `node scripts/gen-traces.mjs --check`. Both must pass.
5. Update `README.md` or `docs/` if a user-visible behaviour changed.
6. Add one entry to `docs/evidence/README.md` for the stage you worked in.
7. Commit in one logical step, open a PR, request a review (`@codex review`), and wait for it before merging.

## Commit and PR conventions

- Conventional commits: `feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`.
- Subject in the imperative, under 72 characters, no trailing period.
- PR body: what changed, why, how it was verified, `Codex: <model> / <effort>`, and the stage it belongs to.
- Small PRs. If a diff touches more than about 200 lines, split it.

## Definition of done

- [ ] `npm test` passes locally and in CI.
- [ ] `node scripts/gen-traces.mjs --check` passes.
- [ ] New behaviour has a test that fails without the change.
- [ ] No new dependency, no build step, no secret, no real data.
- [ ] Docs updated if a user-visible behaviour changed.
- [ ] Evidence entry added for the stage.
- [ ] Page still loads with the console clean at http://localhost:4173.

## Do not

- Add React, Vue, Tailwind, TypeScript, a bundler, a test runner other than `node --test`, or a linter that needs install.
- Add authentication, a database, a backend, or a hosted service.
- Rewrite the schema without bumping `SCHEMA_VERSION` and writing the migration note in `docs/trace-schema.md`.
- Commit `data/traces.json` by hand. Generate it.
- Put employer names, internal metrics or customer details anywhere in this repo.
