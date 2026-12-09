# turntrace schema v0.1

One file describes one voice-agent turn. Everything is milliseconds, measured from the start of the turn. The format is deliberately boring: an array of spans, each with a stage name, a start and a duration. Anything a viewer can derive, it derives, so a producer never has to agree with a consumer about arithmetic.

## Shape

```json
{
  "schema": "turntrace/v0.1",
  "id": "sample-hindi-code-switch",
  "label": "Hindi code-switch, tool call",
  "source": "synthetic",
  "recorded_at": "2026-12-09T12:00:00.000Z",
  "spans": [
    { "stage": "vad", "start_ms": 0, "dur_ms": 96 },
    { "stage": "stt", "start_ms": 96, "dur_ms": 312 },
    { "stage": "llm", "start_ms": 408, "dur_ms": 364, "detail": "first token" },
    { "stage": "tool", "start_ms": 772, "dur_ms": 188 },
    { "stage": "llm", "start_ms": 960, "dur_ms": 120, "detail": "final tokens" },
    { "stage": "tts", "start_ms": 1080, "dur_ms": 140 },
    { "stage": "playback", "start_ms": 1220, "dur_ms": 900 }
  ],
  "slo": { "time_to_first_audio_ms": 1500 }
}
```

## Fields

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `schema` | string | yes | Must be exactly `turntrace/v0.1` |
| `id` | string | yes | Unique within a file. Non-empty. |
| `label` | string | no | Human label shown in the viewer |
| `source` | string | no | `synthetic`, or the name of the system that exported it |
| `recorded_at` | ISO 8601 string | no | When the turn happened. Display only, never used in maths. |
| `spans` | array | yes | At least one span |
| `slo.time_to_first_audio_ms` | number | no | The budget this turn is judged against |

### Span

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `stage` | string | yes | One of `vad`, `stt`, `llm`, `tool`, `tts`, `network`, `playback`, `other`. An unknown stage is a warning, not an error. |
| `start_ms` | number | yes | Offset from the start of the turn, `>= 0` |
| `dur_ms` | number | yes | Duration, `> 0` |
| `detail` | string | no | Free text, for example `first token` or `final tokens` |

## Derived values

Consumers compute these; producers must not send them.

| Value | Rule |
| --- | --- |
| `span.end_ms` | `start_ms + dur_ms` |
| `turn_end_ms` | the latest span end |
| `first_audio_ms` | the earliest end of a `tts` span, or `turn_end_ms` when the trace has no `tts` span |
| `gap_ms` | `turn_end_ms - sum(dur_ms)` when positive, else `0`. Dead time between spans. |
| `parallel_ms` | `sum(dur_ms) - turn_end_ms` when positive, else `0`. Time saved by overlapping stages. |
| `stage_totals_ttfa` | per stage, how much of the window before the first audio frame that stage occupies. A span running past the first audio frame contributes only its part before it, so playback never dominates the breakdown. |

Two spans may overlap. That is how a producer says two stages ran at the same time, and it is why `parallel_ms` exists.

## Validation rules

- `schema` must equal `turntrace/v0.1`.
- `spans` must be a non-empty array of objects.
- `start_ms` and `dur_ms` must be finite numbers; `start_ms >= 0`; `dur_ms > 0`.
- Unknown `stage` values produce a warning and are still rendered, under the stage name given.
- Every error carries a JSON path, for example `trace.spans[2].dur_ms`, so a producer can fix it without guessing.

## Versioning

The schema string carries the version. A breaking change bumps it and gets a migration note here in the same pull request. Adding an optional field does not bump the version.

- `v0.1` (December 2026): first version.
