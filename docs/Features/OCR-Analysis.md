# Optional local OCR analysis

For developers and agents. User docs: none. OCR is not reachable in the product: nothing outside `src/services/agentTimeline/ocr/` calls the pipeline.

OCR here means a set of Agent Timeline contracts and a tested, dependency-injected local pipeline that turns on-screen text into `onscreen-text` events. It is not wired into the production analysis job, and there is no concrete OCR worker, language-package downloader, cache or Analysis workspace input. The Agent Timeline has a separately queryable `text` channel and accepts persisted `onscreen-text` events, so a future worker only has to fill them.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 150" role="img" aria-label="Shots and visual changes become frame candidates; the decision gate checks profile, packages and benchmarks; the injected worker reads leased frames; normalization produces onscreen-text events">
<rect x="10" y="20" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="80" y="40" text-anchor="middle">Candidate selection</text>
<text x="80" y="56" text-anchor="middle" class="docs-diagram-muted">shots + changes</text>
<rect x="180" y="20" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="250" y="40" text-anchor="middle">Decision gate</text>
<text x="250" y="56" text-anchor="middle" class="docs-diagram-muted">profile, packs, bench</text>
<rect x="350" y="20" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="420" y="40" text-anchor="middle">Injected worker</text>
<text x="420" y="56" text-anchor="middle" class="docs-diagram-muted">leased frame</text>
<rect x="520" y="20" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="595" y="40" text-anchor="middle">Normalization</text>
<text x="595" y="56" text-anchor="middle" class="docs-diagram-muted">onscreen-text events</text>
<line x1="150" y1="42" x2="176" y2="42" class="docs-diagram-line"/>
<line x1="320" y1="42" x2="346" y2="42" class="docs-diagram-line"/>
<line x1="490" y1="42" x2="516" y2="42" class="docs-diagram-line"/>
<rect x="350" y="96" width="140" height="40" rx="6" class="docs-diagram-box"/>
<text x="420" y="120" text-anchor="middle">Frame provider</text>
<line x1="420" y1="96" x2="420" y2="68" class="docs-diagram-line"/>
</svg>

`runLocalOcrPipeline` computes the cache key, asks the injected worker for its availability, runs the decision gate and, only when the gate says `enabled`, walks the candidates in order: it acquires a frame lease from the injected frame provider, hands the frame to the worker, stores the recognized regions with analyzer and model provenance, and releases the lease in a `finally` block. After the last candidate it normalizes all recognitions into events.

**Candidate selection** (`selectOcrFrameCandidates`) produces, per shot:

- one representative frame: the shot's keyframe time, or its middle;
- extra candidates only from caller-supplied image-hash or text-region-hash change signals inside the shot;
- source-time half-open intervals that end at the next candidate or at the shot boundary.

It does not decode media, so it cannot turn into a frame scan. `maxChangeCandidatesPerShot` caps the extra candidates; without it the count is unbounded. The analysis profiles estimate 0 text keyframes per shot for Quick, 1 for Balanced and 3 for Deep.

**Normalization** (`normalizeOcrRecognitions`) applies NFKC, collapses whitespace and lower-cases the text for comparison, keeps the original text, and merges recognitions only across adjacent sampled intervals, and only when text, language and box (rounded to 0.1) match. Each event carries normalized and original text, confidence, an optional normalized box, language, a rule-based kind (`subtitle`, `title`, `lower-third`, `sign` or `unknown`), the keyframe time, analyzer and model provenance and a half-open visibility span.

## Key files

| File | Role |
|---|---|
| `src/types/agentTimeline/ocr.ts` | Request, candidate, decision and result types |
| `src/services/agentTimeline/ocr/localOcrPipeline.ts` | `runLocalOcrPipeline` |
| `src/services/agentTimeline/ocr/localOcrRuntimeContracts.ts` | Worker, frame provider and lease interfaces |
| `src/services/agentTimeline/ocr/ocrCandidateSelection.ts` | Frame candidates per shot |
| `src/services/agentTimeline/ocr/ocrDecisionGate.ts` | `decideOcrExecution` |
| `src/services/agentTimeline/ocr/ocrNormalization.ts` | Text normalization and events |
| `src/services/agentTimeline/ocr/ocrCacheKey.ts` | `createOcrCacheKey` |
| `src/services/agentTimeline/benchmark/analysisBenchmarkGate.ts` | Benchmark gate shared with other channels |
| `src/services/agentTimeline/profiles/analysisProfiles.ts` | `ocrKeyframesPerShot` per profile |

## Contracts and invariants

- **No upload, no stored pixels.** The worker receives a transient `Blob`, `ImageBitmap` or `VideoFrame` lease; raw pixels, `Blob`s, `ImageBitmap`s, `VideoFrame`s and Base64 data are never result or manifest fields.
- **The gate only decides.** `decideOcrExecution` never downloads packages or starts an engine. In order, it returns:
  - `disabled` for the Quick profile;
  - `unavailable` when the engine is not `ready` or a requested language has no pack or an unavailable one;
  - `blocked` when the packs to download exceed `maximumRequiredDownloadBytes`;
  - `requires-local-download` when a pack must be downloaded first; the pipeline then reports `unavailable` and does not run;
  - `blocked` without a benchmark policy for the same profile and the `text` channel;
  - `enabled` or `blocked` from the benchmark gate.
- **Balanced and Deep need real benchmark evidence.** The shared gate requires real measurements for the required platforms and scenarios, cold and warm, within the profile's runtime, memory and artifact-bytes-per-minute budgets, and no redundant decode on a warm cache. An explicit Deep choice does not bypass it.
- **Language packages** record ID, version, size, state and local-bundled or local-download provenance.
- **Cancellation** is checked at candidate boundaries; a cancelled run returns status `cancelled` with no events.
- **Cache key.** `createOcrCacheKey` hashes source identity, profile, analyzer and model IDs and versions, the sorted language set and the candidate metadata and hashes. It never includes decoded frames.

## Tests

`tests/unit/agentTimelineOcr.test.ts` covers candidate selection, adjacent deduplication into half-open spans, the Quick, Balanced and Deep gate decisions, local download requirements, frame-lease release with no frame payload in the result, cancellation and stable cache keys.

```bash
npx vitest run tests/unit/agentTimelineOcr.test.ts
```

## Debugging

- A result with status `disabled`, `unavailable` or `blocked` carries `decision.reasons`: `quick-profile-disabled`, `engine-unavailable`, `language-pack-unavailable`, `download-budget-exceeded`, `language-pack-download-required`, `benchmark-evidence-required` or `benchmark-gate-failed`. The last one hides the benchmark gate's own failures; run the gate on the same measurements to see them.
- `decideOcrExecution` throws `TypeError` when no language is given and `RangeError` for an invalid download budget.
- `processedCandidateCount` shows how far a cancelled run got.
- How benchmark measurements are collected: [Agent Timeline benchmarking](./Agent-Timeline-Benchmarking.md).
