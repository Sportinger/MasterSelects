# Face analysis: inside

For developers and agents. User docs: [Face analysis](./Face-Analysis.md).

## Architecture

Face analysis runs fully in the browser, without the Native Helper and without uploading frames. A dedicated worker runs two OpenCV models on ONNX Runtime Web's WASM backend: YuNet (`face_detection_yunet_2026may.onnx`) finds face boxes and five landmarks, SFace (`face_recognition_sface_2021dec.onnx`) gives the embeddings for anonymous identity grouping. WASM keeps face analysis independent of the editor's WebGPU renderer and avoids a driver-level WebGPU model-initialization hang seen on some Windows systems.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 120" role="img" aria-label="Sampled video frames go to the face worker, which runs YuNet detection and SFace grouping on WASM; the identity tracker writes people and appearances into the Analysis sidecar of the media file, which the Analysis tab, the Preview overlay, the timeline face ranges and the AI tools read">
<rect class="docs-diagram-clip" x="10" y="40" width="130" height="40" rx="6"/><text x="75" y="65" text-anchor="middle" fill="currentColor" font-size="13">Sampled frames</text>
<rect class="docs-diagram-highlight" x="180" y="40" width="170" height="40" rx="6"/><text x="265" y="65" text-anchor="middle" fill="currentColor" font-size="13">Worker: YuNet + SFace</text>
<rect class="docs-diagram-clip--alt" x="390" y="40" width="130" height="40" rx="6"/><text x="455" y="65" text-anchor="middle" fill="currentColor" font-size="13">Identity tracker</text>
<rect class="docs-diagram-lane" x="560" y="10" width="190" height="34" rx="6"/><text x="655" y="32" text-anchor="middle" fill="currentColor" font-size="13">Analysis/&lt;media-id&gt;.json</text>
<rect class="docs-diagram-muted" x="560" y="76" width="190" height="34" rx="6"/><text x="655" y="98" text-anchor="middle" fill="currentColor" font-size="12">Tab, Preview, timeline, AI tools</text>
<g stroke="currentColor" stroke-width="1.5" fill="none"><path d="M140 60 L180 60"/><path d="M350 60 L390 60"/><path d="M520 55 L560 30"/><path d="M655 44 L655 76"/></g>
</svg>
<figcaption>One sidecar per imported source; every view and tool reads it.</figcaption>
</figure>

- **Models.** The first run downloads about 39 MB of pinned model files (YuNet about 0.2 MB, SFace about 38.7 MB). `FaceAnalysisRuntime` checks the exact size and SHA-256 of each and keeps valid responses in the browser cache; a tracker revision needs re-analysis but reuses the cached models.
- **Sampling.** The profile sets the cadence: **Quick** 1 fps, **Balanced** 2 fps. Faces use their own aspect-preserving frame with a long edge of at most 640 px; motion analysis keeps its lower-resolution path. Preprocessing and five-point alignment use typed arrays, not `OffscreenCanvas`, which keeps the Linux/Mesa main-thread fallback rules ([Linux / Mesa GPU](./Linux-Mesa-GPU.md)).
- **Grouping.** The tracker uses SFace's calibrated cosine boundary plus a small transient set of pose exemplars per identity, which reduces false splits from lighting, profile views and partial occlusion. Faces smaller than 36 px in the 640 px frame are excluded from identity grouping and become **Needs review** tracks: consolidated short visual tracks without an identity claim.
- **Results.** With a project open, the durable result is a versioned `Analysis/<media-id>.json` artifact: sampled source timestamps, normalized boxes, five normalized landmarks, confidence, anonymous labels (`Person 1`), compact appearance ranges and the runtime backend. Project load restores it whenever a clip needs analysis hydration; it never depends on browser-cache data. Raw SFace embeddings exist only while a clip is analyzed: never in project data, never returned to the AI chat.
- **Ownership by source.** Analysis belongs to the imported video, not to a timeline clip ID. Trimming changes only the clip's visible source window; splits, range cuts and copy/paste derivatives share the same in-memory analysis object and sidecar. New clip instances hydrate compatible motion and face data from it, and corrections or clearing are published to every clip that uses it.
- **Face crops** for the people strip and review tracks live in a bounded memory cache and as versioned JPEGs in `Cache/face-thumbnails`, so they load without video seeks after a reload. Crops are requested only when their tile is near the viewport; equal requests share one pending blob.
- **Analysis tab.** `AnalysisActionCenter` shows one pill per channel. **Analyze all** builds a coalesced job graph: repeated clicks observe the same run, compatible finished channels are reused, Focus/Faces and the cut scan serialize on the shared source decoder, transcript work may run in parallel. AI scene descriptions stay a separate opt-in because they cost credits and send pictures out. A metrics-only pass keeps compatible face observations; a face-only pass keeps existing focus and motion samples but does not guarantee a metrics baseline.
- **Scope and profile** (`analysisScopeProfileExecution.ts`). Used Ranges, Selection and an overlapping In/Out hand the runner that exact source interval and cadence. Faces are unavailable for **Source** scope, because identities stay clip-range scoped; Focus & Motion can use the whole source. Scene cuts stay a frame-accurate, source-wide 160 × 90 scan. **Deep** and **Custom** are blocked: `localVisualProfileIsSupported` accepts only Quick and Balanced, and the tab shows the blocked reason instead of falling back silently to another pass.
- **Errors.** Download, model-load, worker and inference failures are stored on the clip; the read tool returns the exact module error with `success: false`.

### AI tools

The hosted agent gets these through the normal tool path (definitions in `src/services/aiTools/definitions/analysis.ts`):

- `startClipFaceAnalysis({ clipId })` starts the browser job.
- `getClipFaceAnalysis({ clipId })` polls status and returns people with source and timeline appearance ranges, the queried `timelineRange` and bounded **Needs review** tracks with representative boxes; appearances are already mapped to the clip's timeline.
- `getClipFaceAnalysis({ clipId, includeObservations: true, limit: 20 })` adds bounded sampled boxes and landmarks, each marked identity-eligible, needs review or manually assigned.
- `personId` accepts the exact ID or a visible label (`Person 6`, `person-6`, `6`); the response carries `personResolution`, and an unresolved request lists the available label/ID pairs.
- `mergeClipFacePeople({ clipId, sourcePersonId, targetPersonId })`, `moveClipFaceAppearance({ clipId, sourcePersonId, targetPersonId, sourceTime })` and `assignClipFaceReviewCandidate({ clipId, candidateId, targetPersonId })` correct the grouping with IDs from the latest read, update the Analysis tab and persist the corrected frames in the sidecar.
- **Keep only one person.** A read filtered by `personId` treats the appearances as keep ranges, merges overlaps, computes the complement inside `timelineRange` and returns it as `keepOnlyCutPlan` with a ready `cutRangesFromClip` call. The chat passes that plan unchanged; the cut tool splits end to start and cuts linked audio with the video, so the chat must not pre-split the clip or delete audio separately.

### Models and licences

- [YuNet in OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet): MIT licence of the model directory.
- [SFace in OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface): Apache-2.0 licence of the model directory.
- Post-processing and alignment follow OpenCV's [FaceDetectorYN](https://github.com/opencv/opencv/blob/4.x/modules/objdetect/src/face_detect.cpp) and [FaceRecognizerSF](https://github.com/opencv/opencv/blob/4.x/modules/objdetect/src/face_recognize.cpp).

### Benchmark evidence for Deep and Custom

No evidence switches Deep or Custom on today: `analysisBenchmarkGate` is read only by the OCR decision gate (`ocrDecisionGate.ts`). The collector records the evidence a future profile gate needs. Run it with `node scripts/agent-timeline/collect-real-media-benchmark.mjs --help`: pass an explicitly selected licensed media file, its measured duration, a scenario ID, a profile and a registered **local-only** dev-bridge benchmark runner. The collector records cold and warm runs for cuts, focus/motion, faces and audio separately. It fingerprints the file without saving its path, requires the runner to confirm the cache state and that it used no network or cloud, and records the elapsed ratio, device and platform, artifact bytes, peak memory when exposed and warm redundant decode seconds.

Clear only local analyzer, model and artifact caches before a cold pass, reopen the same project and wait five seconds after the reload. Do not clear caches between the warm primer and the warm measurement. Missing memory, artifact or decode observations stay `null` and make the report non-qualifying; they are never replaced by zero. The collector registers no production runner itself, so it cannot start paid or cloud analysis by accident.

The registered runner receives `{ pass: "baseline" | "analysis", localOnly: true, mediaPath, mediaFingerprint, durationSeconds, scenarioId, profile, analyzer, cacheState }` through the authenticated dev bridge and returns `agent-timeline-real-media-benchmark/v1` with `kind: "agent-timeline-local-analysis-pass"`, `networkUsed: false`, `cloudUsed: false`, its confirmed cache state and reset flag, the exact channel set, platform and device class, elapsed milliseconds and any observable peak memory, artifact bytes and redundant decode.

## Key files

| Area | Files |
|---|---|
| Runtime and worker | `src/services/faceAnalysis/FaceAnalysisRuntime.ts`, `faceAnalysisWorker.ts`, `modelCatalog.ts` |
| Identities | `faceIdentityTracker.ts`, `faceIdentityCorrections.ts`, `faceReviewCandidates.ts` |
| Storage | `faceAnalysisPersistence.ts`, `faceCropThumbnailCache.ts` |
| Analysis tab | `src/components/panels/properties/AnalysisTab.tsx`, `AnalysisActionCenter.tsx`, `analysisScopeProfileExecution.ts`, `FacePeopleSummary.tsx`, `FaceReviewSummary.tsx` |
| AI tools | `src/services/aiTools/definitions/analysis.ts`, `src/services/aiTools/handlers/analysis.ts` |

## Contracts and invariants

- Identity labels are local to one complete pass and never name real people.
- No embedding is persisted or sent to a provider; only boxes, landmarks, labels and ranges are stored.
- One correction state per source: the people strip, scene cards and AI tools use the same correction services; no second people state exists.
- A clip with a negative source in-point keeps the Analysis panel; that range is unavailable for estimates and scoped execution, while valid full-source analysis stays accessible.

## Tests

`tests/unit/`: `faceIdentityTracker`, `agentTimelineFaceIdentity`, `faceAnalysisPersistence`, `faceCropThumbnailCache`, `FacePeopleSummary`, `aiToolFaceAnalysisHandlers`, `timelineFaceRangeOverlay`.

## Debugging

- `Logger.enable('FaceAnalysisRuntime')` shows model download, hash checks and worker start.
- `getClipFaceAnalysis` returns the stored error of a failed run instead of an empty result.
