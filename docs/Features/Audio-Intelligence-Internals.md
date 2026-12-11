# Audio Intelligence internals

For developers and agents. User docs: [Audio Intelligence](./Audio-Intelligence.md). Where audio state and artifacts live: [Audio architecture](./Audio-Workstation.md).

## Architecture

Audio Intelligence turns persisted audio analysis into reusable source-time evidence for the Analysis tab, the Agent Timeline, AI tools and non-destructive audio edits. It analyses the source audio; the results are durable artifacts that go stale when the identity of their input audio changes.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 210" role="img" aria-labelledby="ai-audio-arch-title">
<title id="ai-audio-arch-title">startClipAudioIntelligence runs five stages in a worker: voice activity, transcript alignment, speech markers, prosody and room tone. They write artifacts next to the loudness and onset artifacts. The Analysis tab, the Agent Timeline, the AI tools and the audio edits read those artifacts.</title>
<defs><marker id="ai-audio-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="200" height="170" rx="6" />
<text x="110" y="48" text-anchor="middle">Five stages</text>
<text x="110" y="78" text-anchor="middle" class="docs-diagram-muted">voice activity</text>
<text x="110" y="100" text-anchor="middle" class="docs-diagram-muted">alignment</text>
<text x="110" y="122" text-anchor="middle" class="docs-diagram-muted">speech markers</text>
<text x="110" y="144" text-anchor="middle" class="docs-diagram-muted">prosody</text>
<text x="110" y="166" text-anchor="middle" class="docs-diagram-muted">room tone</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="290" y="60" width="180" height="90" rx="6" />
<text x="380" y="96" text-anchor="middle">Artifacts</text>
<text x="380" y="120" text-anchor="middle" class="docs-diagram-muted">+ loudness, onsets</text>
<path d="M210 105 L286 105" stroke="currentColor" stroke-width="1.5" marker-end="url(#ai-audio-arrow)" />
<rect class="docs-diagram-clip" x="560" y="10" width="190" height="40" rx="6" />
<text x="655" y="35" text-anchor="middle">Analysis tab</text>
<rect class="docs-diagram-clip" x="560" y="60" width="190" height="40" rx="6" />
<text x="655" y="85" text-anchor="middle">Agent Timeline</text>
<rect class="docs-diagram-clip" x="560" y="110" width="190" height="40" rx="6" />
<text x="655" y="135" text-anchor="middle">AI tools</text>
<rect class="docs-diagram-clip" x="560" y="160" width="190" height="40" rx="6" />
<text x="655" y="185" text-anchor="middle">Audio edits</text>
<path d="M470 90 L556 30" stroke="currentColor" stroke-width="1.5" marker-end="url(#ai-audio-arrow)" />
<path d="M470 100 L556 80" stroke="currentColor" stroke-width="1.5" marker-end="url(#ai-audio-arrow)" />
<path d="M470 110 L556 130" stroke="currentColor" stroke-width="1.5" marker-end="url(#ai-audio-arrow)" />
<path d="M470 120 L556 180" stroke="currentColor" stroke-width="1.5" marker-end="url(#ai-audio-arrow)" />
</svg>
<figcaption>The stages write artifacts; every consumer reads artifacts and never starts provider work by reading.</figcaption>
</figure>

### Stages

`startClipAudioIntelligence` runs stages 3 to 7 below, or a requested subset, as one background job. Loudness and onsets are made by their own generators and only read here.

1. **Loudness envelope**: RMS/LUFS and peak windows (Loudness Envelope generator).
2. **Onset map**: transients and rhythmic attacks (Beat/Onset generator).
3. **Voice activity**: speech and non-speech spans from Silero VAD.
4. **Transcript alignment**: provider or synthetic word timing refined against the audio; skipped with "Transcript unavailable." without a transcript.
5. **Speech markers**: breaths (from short VAD gaps of 0.12 to 1.2 s), fillers (per-language lexicon, German and English), repetitions, false starts and long pauses (word gaps of at least 1 s with no VAD speech).
6. **Prosody**: pitch (YIN), speech rate and energy curves with a summary.
7. **Room tone**: ranked low-noise source ranges and the noise floor.

The VAD model is pinned to Silero VAD **v5.1.2** (`audioIntelligenceModelCatalog.ts`), fetched once from its GitHub release path and checked against a fixed checksum. Its URL, cache version, manifest provenance and analyzer version keep that exact version, so stored results are read the same way later.

### Artifacts and Agent Timeline

| Artifact | Signal | Agent Timeline and editing |
|---|---|---|
| `loudness-envelope` | RMS/LUFS and peak windows | loudness, quality, silence level, classification evidence |
| `onset-map` | timestamped attacks | transient and onset-rate evidence |
| `voice-activity` | speech spans with confidence | speech coverage; gaps become silence candidates and pause events |
| `transcript-timing` | source-aligned word times | refined word ranges for speech analysis |
| `speech-markers` | breath, filler, repetition, false start, long pause | `speech-marker` events; repetition and false start map to disfluency |
| `prosody-contour` | pitch, rate, energy | Analysis UI evidence |
| `room-tone-profile` | ranked quiet candidates, noise floor | preferred `room-tone-fill` sources; no timeline event |

- Agent Timeline materialization keeps analyzer and model provenance and artifact references on the loudness, onset, VAD and speech-marker events. Missing coverage stays missing; it is never read as an empty result.
- Background Agent Timeline persistence reacts to completed source-analysis changes only, not to playback, selection, placement or progress, and refreshes only the affected sources. Packaged artifacts use direct content-addressed lookup and a shared source index; unrelated package sidecar writes do not invalidate it.
- Folder-backed projects read linked analysis binaries on demand when a `.msproj` opens instead of hydrating the whole binary cache before the timeline restores. Ordinary saves keep unread binary references; standalone package encoding embeds them.

### Analysis UI

The Analysis tab's overview has an **Audio** sparkline lane (loudness and VAD) and a **Markers** needle lane (`analysisOverviewPainter.ts`). The Action Center has an **Audio intelligence** pill: one button that runs or, while running, cancels, with state, progress and marker count (the count only when all stages exist, otherwise "Partially analyzed"); for an audio source only the transcript and audio cards show. The Analysis settings render `AnalysisAudioSettings` with the age of the VAD, alignment, marker, prosody and room-tone artifacts (`useAnalysisAudioIntelligence.ts`) and one Run, Re-run or Cancel button. Pills and lanes read artifacts only. **Analyze all** transcribes first and then runs these stages with the other analyses.

### AI tools

| Tool | Purpose |
|---|---|
| `startClipAudioIntelligence` | all five stages or a subset in one background job |
| `findSilentSections` | silence from VAD first, RMS second, transcript gaps last, with an honest `detectionSource` |
| `getSpeechMarkers` | a bounded page of markers in source and timeline time, with kind filters, counts, confidence and prosody summary |
| `getTimelineAnalysis` | bounded Agent Timeline audio and speech events with coverage and provenance |

Marker text follows `includeText` and the explicit external-data consent redaction when read through the Agent Timeline; times, kinds, confidence and counts stay available without the text.

### Editing integration

- **Silence removal** loads the freshest non-stale `voice-activity` artifact first. Speech gaps become `AudioSilenceRange` values; an overlapping persisted loudness curve supplies `rmsDb`, otherwise the range is marked with the −60 dB fallback. With VAD only the minimum length applies (`minSilenceSeconds`, default 0.32 s); the threshold is ignored, and only artifacts of the unedited source count (`audioEditDetectionArtifacts.ts`). Without readable VAD the live RMS detector runs (`audioDetectionActions.ts`).
- **Zero-crossing snap.** The decode used for live RMS also snaps every detected edge to the nearest zero crossing on channel 0 within 10 ms (`sampleAccurateSnap.ts`). VAD ranges try the same decode only for snapping and stay usable without it.
- **Room-tone fill** uses `roomToneProfileToFillParams` from the freshest non-stale profile; only without one does it run the live RMS quiet-range heuristic.

## Key files

| Area | File |
|---|---|
| Stages, runtime, worker | `src/services/audio/intelligence/` |
| Loudness, onsets | `src/services/audio/LoudnessEnvelopeGenerator.ts`, `src/services/audio/BeatOnsetAnalysisGenerator.ts` |
| Clip action | `src/stores/timeline/clip/clipAudioIntelligenceActions.ts` |
| Agent Timeline | `src/services/agentTimeline/artifacts/audioIntelligencePayloadLoader.ts`, `src/services/agentTimeline/adapters/audioIntelligenceLegacyAdapter.ts` |
| AI tools | `src/services/aiTools/definitions/analysis.ts`, `src/services/aiTools/handlers/speechMarkers.ts` |
| Silence detection, snap | `src/stores/timeline/audioEdit/audioDetectionActions.ts`, `src/services/audio/sampleAccurateSnap.ts` |
| Analysis UI | `src/components/panels/properties/AnalysisAudioSettings.tsx`, `src/components/panels/properties/useAnalysisAudioIntelligence.ts` |

## Contracts and invariants

- **Read never starts work.** The settings card and the lanes only read artifacts; only **Run**, **Analyze all** or the AI tool start the job.
- **Freshness.** Each artifact carries the source fingerprint and the analyzer identity (for alignment and markers also the transcript hash). Stale results are regenerated, not reused; explicit regeneration bypasses completed and persisted results.
- **Missing is not empty.** A stage without coverage reports missing, never zero findings.
- **Source reuse.** Unchanged sources reuse persisted waveform manifests before reading or decoding audio again; source id, file name, size, modification time and analyzer identity validate the reuse. Split clips share completed previews and resident pyramid arrays even when the browser hands out different `File` objects; concurrent cache reads share one payload load.
- **Workers and queues.** Waveform previews, pyramid statistics, derived edit statistics and packed waveform encoding run in dedicated module workers; PCM and cached statistics move in bounded blocks without detaching playback data, and workers end on completion, cancel or failure. Cold source analysis runs one source at a time; cache-worker jobs and derived edit jobs have their own bounded queues. Runtime owners and queues survive hot reloads.
- **Small updates.** Background progress publishes small throttled updates and complete previews once. Undo comparisons inspect only changed clips and media items instead of serializing the timeline on every progress update.
- **Write batches.** Decoding, proxy extraction and waveform calculation run outside the project artifact write batch; only the finished payload and its manifest are batched, so a manual save does not wait for an analysis job.

## Tests

| Area | Tests |
|---|---|
| Generator, manifests, worker | `tests/unit/audio/audioIntelligenceGenerator.test.ts`, `tests/unit/audio/audioIntelligenceManifests.test.ts`, `tests/unit/audio/audioIntelligenceWorkerHandlers.test.ts` |
| VAD, alignment | `tests/unit/audio/vadSegmentation.test.ts`, `tests/unit/audio/acousticRefineAlignment.test.ts` |
| Markers | `tests/unit/audio/breathDetection.test.ts`, `tests/unit/audio/fillerDetection.test.ts` |
| Prosody | `tests/unit/audio/prosodyAnalysis.test.ts`, `tests/unit/audio/prosodyWriter.test.ts`, `tests/unit/audio/yinPitch.test.ts` |
| Room tone | `tests/unit/audio/roomToneProfiler.test.ts` |
| Snap, silence detection | `tests/unit/audio/sampleAccurateSnap.test.ts`, `tests/unit/audioDetectionActions.test.ts` |
| Agent Timeline adapter | `tests/unit/audioIntelligenceAdapter.test.ts` |
| AI tools | `tests/unit/aiToolFindSilentSections.test.ts`, `tests/unit/aiToolSpeechMarkers.test.ts` |

## Debugging

- `Logger.enable('AudioIntelligence')` logs the runtime's jobs, stages and failures.
- A stage listed as skipped in the job result names its reason ("Transcript unavailable." for alignment without a transcript).
- `findSilentSections` reports its `detectionSource`; `rms` or transcript gaps mean no readable VAD artifact was found.
