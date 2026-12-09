# Codex evidence pack

One row per unit of work, added as the work happens. This is the artifact the challenge judges: it shows which stage each task belonged to, which model and reasoning effort was used, and what a human decided.

Rules:
- Add the row in the same PR as the work.
- Model names as the tool reported them. If unsure, write what the Codex session header showed.
- "Human" means what the maintainer decided, corrected or rejected. An empty human column across the whole pack reads as an unexamined submission.

| # | Stage | Date | Task | Model / effort | Artifact | Human decision |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Understand | 2026-12-09 | Framed the problem: voice teams cannot compare turn latency because every stack exports a different shape | Codex / high (planning session) | `README.md` problem section, `plan.md` stage 1 | Kept the scope to one turn and one file; rejected a hosted collector as too big for a month |
| 2 | Plan | 2026-12-09 | Drafted schema v0.1, derived-value rules, and the eight-stage schedule | Codex / high | `docs/trace-schema.md`, `plan.md` | Chose milliseconds from turn start over absolute timestamps; chose to derive `first_audio_ms` instead of asking producers for it |
| 3 | Build | 2026-12-09 | Scaffolded validator, stats, waterfall geometry, viewer, generator, CLI | Codex / medium | `src/`, `app.mjs`, `scripts/` | Required zero dependencies and no build step; cut compare mode to v0.2 |
| 4 | Test | 2026-12-09 | Wrote the first `node --test` suite plus the data-integrity and determinism guards | Codex / medium | `tests/`, `ci.yml` | Added the `--check` determinism guard after a hand-edited data file broke a test |
| 5 | Ship | 2026-12-09 | Published the scaffold to GitHub Pages so the live URL exists from day one | Codex / low | Pages URL, first commit | Public repo from the first commit, no private history to leak later |
| 6 | Automate | 2026-12-09 | Added CI and the weekly benchmark workflow | Codex / low | `.github/workflows/` | Weekly cron rather than nightly, to stay inside the free Actions budget |

## To fill before submission

- Review stage: at least eight PRs with an `@codex review` comment, each linked here.
- Document stage: the screen recording, the CHANGELOG, the dev.to post.
- Automate stage: the first green scheduled run, with its run URL.
- Model discipline: one row per PR, so the policy in `AGENTS.md` is visible in practice and not just stated.
