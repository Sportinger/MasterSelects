# Debugging and logging

For developers and agents. More: [Agent debug tools](./Debugging-Agent-Tools.md) · [Chunk recovery and deploys](./Debugging-Recovery.md) · [Playback debugging](./Playback-Debugging.md).

MasterSelects includes a Logger service plus several playback and health monitors that are surfaced both in the browser console and through the AI bridge.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-labelledby="debug-flow-title">
<title id="debug-flow-title">Diagnostics flow: modules log through the Logger into a 500-entry buffer; the console, LogSync and the runtime-diagnostics buffer read it; playback and pipeline monitors feed the AI bridge tools getStats, getLogs and getPlaybackTrace; production builds send ERROR entries to the diagnostics feed that the error ledger reads.</title>
<rect class="docs-diagram-clip" x="10" y="20" width="130" height="44" rx="6" />
<text x="75" y="47" text-anchor="middle">Logger.create()</text>
<rect class="docs-diagram-clip" x="10" y="86" width="130" height="44" rx="6" />
<text x="75" y="113" text-anchor="middle">monitors</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="200" y="20" width="160" height="44" rx="6" />
<text x="280" y="47" text-anchor="middle">buffer (500 entries)</text>
<rect class="docs-diagram-lane" x="420" y="10" width="160" height="30" rx="4" />
<text x="500" y="30" text-anchor="middle">console, LogSync</text>
<rect class="docs-diagram-lane" x="420" y="50" width="160" height="30" rx="4" />
<text x="500" y="70" text-anchor="middle">AI bridge tools</text>
<rect class="docs-diagram-lane" x="420" y="96" width="160" height="30" rx="4" />
<text x="500" y="116" text-anchor="middle">diagnostics feed</text>
<rect class="docs-diagram-clip" x="620" y="91" width="130" height="40" rx="6" />
<text x="685" y="116" text-anchor="middle">error ledger</text>
<path d="M140 42 L196 42" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M360 36 L416 25" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M360 46 L416 65" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M360 54 L416 108" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M140 108 L416 68" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M580 111 L616 111" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>Production builds upload ERROR entries; the ledger joins them with the shared status and git.</figcaption>
</figure>

Runtime diagnostics and app-open analytics identify the application version,
build timestamp, exact Git commit and release ID. Production builds emit the same
identity in `build-info.json`. A release ID is assigned only to a clean Git checkout;
development builds and locally modified sources are explicitly distinguishable.
Reports without these fields must not be attributed to a later commit.
The build timestamp remains available for comparing successive deployments.

The Logger service (`src/services/logger.ts`) provides:

| Feature | Description |
|---|---|
| Log levels | `DEBUG`, `INFO`, `WARN`, `ERROR` with level filtering |
| Module filtering | Enable debug logs for specific modules only |
| In-memory buffer | 500 entries stored for inspection |
| Global access | `window.Logger` in the browser console |
| AI-agent support | Structured summaries for tool inspection |
| Timestamps | Timestamp prefixes enabled by default |
| Stack traces | Captured when an error object is logged |
| Log sync | Development log sync through `window.LogSync` |

Default log level: `WARN`. Errors are always shown and always buffered. `WARN` and `ERROR` entries are buffered even when they are not displayed.

### Console commands

All commands are available via `window.Logger` or just `Logger` in the browser console.

**Enable or disable debug logs**

```javascript
Logger.enable('WebGPU,FFmpeg,Export')
Logger.enable('*')
Logger.disable()
```

**Set the log level**

```javascript
Logger.setLevel('DEBUG')
Logger.setLevel('INFO')
Logger.setLevel('WARN')
Logger.setLevel('ERROR')
```

**Inspect logs**

```javascript
Logger.getBuffer()
Logger.getBuffer('ERROR')
Logger.getBuffer('WARN')
Logger.search('device')
Logger.errors()
Logger.dump(50)
Logger.summary()
Logger.export()
```

**Status and configuration**

```javascript
Logger.status()
Logger.modules()
Logger.clear()
Logger.setTimestamps(false)
```

### Log sync

In development mode the browser automatically syncs redacted log summaries to the dev server every 2 seconds.

`window.LogSync` exposes:

```javascript
LogSync.status()   // 'running' or 'stopped'
LogSync.stop()
LogSync.start()
LogSync.flush()
```

If the dev bridge token is not present, the browser falls back to `sendBeacon` for the local `/api/logs` endpoint. The payload is still redacted before it leaves the page.

### Usage in code

```typescript
import { Logger } from '@/services/logger';

const log = Logger.create('MyModule');

log.debug('Verbose debugging info', { data });
log.info('Important event');
log.warn('Warning message', data);
log.error('Error occurred', error);
```

In production `log.error` becomes a diagnostic event: the message plus, for an `Error`, its name and message.
A details object adds nothing to the message and its `name` is never the error name (it is often a file
name), so put what explains the failure (counts, states) into the message itself. A deliberate stop
(`AbortError` after a cancel or a project change) is logged with `info`, not `error`.

Timing helper:

```typescript
const log = Logger.create('Export');
const done = log.time('Encoding video');
// ...
done();
```

Grouped logs:

```typescript
const log = Logger.create('Compositor');

log.group('Rendering frame 42', () => {
  log.debug('Collecting layers');
  log.debug('Applying effects');
  log.debug('Compositing');
});
```

### Module naming

Modules are named after their file or class:

| File | Module Name |
|---|---|
| `WebGPUEngine.ts` | `WebGPUEngine` |
| `FFmpegBridge.ts` | `FFmpegBridge` |
| `AudioEncoder.ts` | `AudioEncoder` |
| `ProjectCoreService.ts` | `ProjectCore` |
| `Timeline.tsx` | `Timeline` |
| `Toolbar.tsx` | `Toolbar` |
| `performanceMonitor.ts` | `PerformanceMonitor` |
| `useGlobalHistory.ts` | `History` |

Common module groups:

```javascript
Logger.enable('WebGPU,Compositor,RenderLoop,TextureManager')
Logger.enable('Export,FrameExporter,VideoEncoder,AudioEncoder,FFmpeg')
Logger.enable('Audio,AudioMixer,AudioEncoder,TimeStretch')
Logger.enable('Project,ProjectCore,FileStorage')
Logger.enable('Timeline,Clip,Track,Keyframe')
```

### Agent inspection

The Logger is designed to help AI code assistants understand what is happening in the application.

Summary:

```javascript
const summary = Logger.summary();
// {
//   totalLogs: 234,
//   errorCount: 2,
//   warnCount: 5,
//   recentErrors: [...],
//   activeModules: ['WebGPUEngine', 'Export', 'FFmpegBridge']
// }
```

Search:

```javascript
Logger.search('device lost')
Logger.search('encode failed')
Logger.search('permission denied')
```

Export:

```javascript
const logData = Logger.export();
// Includes config, registered modules, and the buffered logs
```

### Log entry structure

Each log entry contains:

```typescript
{
  timestamp: string;
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
  module: string;
  message: string;
  data?: unknown;
  stack?: string;
}
```

### Monitoring surfaces

The app exposes several runtime monitors that feed the AI debug tools and the console:

| Surface | What it exposes |
|---|---|
| `window.__WC_PIPELINE__` | WebCodecs ring-buffer events, stalls, seeks, timeline views, and aggregate stats |
| `window.__VF_PIPELINE__` | HTMLVideo / VideoFrame ring-buffer events, audio timelines, stall context, and aggregate stats |
| `window.__PLAYBACK_HEALTH__` | Health snapshot, anomaly list, active video states, and recovery helpers |

The playback-related AI tools read from the same sources:
- `getStats`
- `getStatsHistory`
- `getAudioDiagnostics`
- `getLogs`
- `getRuntimeDiagnostics`
- `clearRuntimeDiagnostics`
- `getPlaybackTrace`
- `purgePlaybackPath`
- `samplePlaybackFramePacing`

Those tools surface:
- Engine state and readiness
- Timing breakdowns
- Decoder and drop information
- Playback health and anomaly data
- Cache and slot-deck stats
- Render loop and render dispatcher state
- WebCodecs / VF pipeline event windows
- Audio media element ready/buffer state, Web Audio context latency, routing graph state, and recent audio drift/correction events
- Captured console output, window errors, unhandled rejections, WebGPU uncaptured errors, and device-lost events

`purgePlaybackPath` resets the live playback path at the current playhead without a page reload. It clears VideoSync warmups/seeks, retargets active HTMLVideo/WebCodecs providers, resets GPU-ready state, and can resume playback automatically. The health monitor can invoke the same path when `vf_preview_frame` telemetry shows the playhead target moving while the preview frame remains frozen.

When playback start has to wait for active HTML video readiness, `TimelineState.playbackWarmup` is set until the readiness gate finishes or is canceled. A settled current frame (`HAVE_CURRENT_DATA`, not seeking) starts immediately after a hop or scrub. A last presented frame within 350 ms of the exact mapped source target is also reusable, so playback can start while the decoder catches up behind the active layer's frame hold. The gate and its small `Preparing playback` overlay remain for genuinely cold targets where no reusable frame exists; background VideoSync warmups during normal playback do not look like blocking loading states.

HTML playback stop never moves the playhead. A paused element's clock does not prove its picture, so unless the video already sits at the frame-exact seek position for the playhead, it is seeked there and `vf_stop_resync` is recorded (`src/services/layerBuilder/videoSyncHtmlClipCoordinator.ts`; [Playback debugging](./Playback-Debugging.md#paused-preview-shows-a-neighbouring-frame)).

`getAudioDiagnostics` is the focused bridge tool for audio crackle/dropout debugging. Capture it during audible playback to inspect `mediaSummary`, per-element `buffered.bufferedAheadSeconds`, `routing.context.baseLatencyMs`, `status.drift`, and `events.correctionMs`.

`getStatsHistory` is capped to 1-30 samples, `getAudioDiagnostics` caps the inspected event window and returned event count, `getLogs` caps the returned buffer to 1-500 entries, `getRuntimeDiagnostics` caps returned entries to 1-1000, and `getPlaybackTrace` caps the inspected time window and event count so the bridge stays responsive.

`getRuntimeDiagnostics` reads the browser runtime-diagnostics buffer. Use `clearRuntimeDiagnostics` before a reproducible dev-bridge run; the buffer records console calls, window errors, unhandled rejections, and WebGPU errors/device-loss events.

### Playback debugging

The most useful browser-console globals for playback issues are:

- `window.__WC_PIPELINE__`
- `window.__VF_PIPELINE__`
- `window.__PLAYBACK_HEALTH__`

Useful log modules:

```javascript
Logger.enable('WebCodecsPlayer,PlaybackHealth,LayerCollector')
Logger.enable('VideoSyncManager,ParallelDecode,RenderLoop')
Logger.setLevel('DEBUG')
```

The playback monitors feed the AI bridge stats tools, so `getStats` and `getPlaybackTrace` are the canonical way to capture a reproducible snapshot when the browser console alone is not enough. The full playback checklist is in [Playback debugging](./Playback-Debugging.md).

### Production error ledger

The [repair feed](Social-Operations.md#error-monitoring) updates Fassandra after new error
reports arrive. A restart or a missed notification triggers catch-up from the saved cursor.
The dashboard loads the full usage report on demand.

`node scripts/prod-error-ledger.mjs` (after `git fetch origin`) shows the state of every production
error group: it joins the telemetry in D1, the shared status on the operations host and git. A
`fixed` status counts as released only when its commit is part of a release, and a group shows as
**came back** when people hit it again on a version containing the fix, or after it was closed with a
note starting "Not seen since"; such a group then lists the people since the fix next to the total over
all versions. Automated sessions (tests, crawlers; `functions/lib/diagnosticTraffic.ts`) are listed
separately and never count as people. Server Function errors (component `pages-function`,
`functions/lib/serverFunctionDiagnostics.ts`) have no session or device: they are listed in their own
**server functions** sections of both views and counted as occurrences, at most one per route and error
per minute, never as people. Report-only CSP observations are left out (`reportOnlyCspDiagnosticSql`).
Without a flag it lists only what needs attention; `--all` and `--json` show everything (`server: true`
marks server groups, whose `people` field then holds occurrences). See AGENTS.md section 11.

For a fresh look at a release, `--since 3.5.0` lists only the groups reported from that version or a
later one, and `--since 2026-12-08T22:15Z` those the server received since that time. Nothing is reset.
The counts cover only that window, and the list is split into **new** and **known before** (reported
outside the window, or given a status before it began). With a version, a tab still running an older
build does not count. People are distinct devices here, with their sessions next to them; the other
views count sessions. `--hide ignored,environment` leaves out ignored groups and those the operations
host does not class as `product` (browser noise, unsupported devices, assets of an older deploy); the
first line says how many are hidden.

## Key files

| File | Role |
|---|---|
| `src/services/logger.ts` | Logger, buffer, LogSync |
| `src/services/runtimeDiagnostics.ts` | console, error and device-loss capture |
| `src/services/playbackDebugSnapshot.ts`, `playbackDebugStats.ts` | playback snapshots and stats |
| `src/services/playbackHealthMonitor.ts` | health and anomalies |
| `src/services/wcPipelineMonitor.ts`, `vfPipelineMonitor.ts` | pipeline ring buffers |
| `src/services/aiTools/bridge.ts`, `handlers/stats.ts` | bridge tools |
| `tools/devBridge/vitePlugin.ts` | dev HTTP bridge |
| `scripts/prod-error-ledger.mjs` | production error ledger |
| `src/services/diagnostics/diagnosticReporter.ts` | production diagnostics upload |
| `functions/lib/diagnosticTraffic.ts` | automated-traffic classification |
| `src/engine/core/androidAdapterMemory.ts`, `src/services/diagnostics/gpuStartupProbe.ts` | Android adapter order, startup probe |

## Contracts and invariants

Diagnostics report what happened without hiding or inflating failures. These rules decide the severity and content of particular reports.

### Composition video-load failures

`CompositionRenderer` only prepares sources for video, image, vector-animation and generated-canvas clips (text, solid, math scene, transition overlay). Audio, 3D, MIDI and other clip types are owned by other runtimes and are neither loaded nor reported there. When visual clips still end up without any source, it logs one warning, "no sources loaded for N visual clips", with each clip's real `sourceType` and `mediaFileId`; it repeats only when the composition's clip set changes, not on every re-prepare.

`CompositionRenderer` video-load errors include `mediaErrorCode` (1 aborted, 2 network, 3 decode, 4 unsupported source, or null), `readyState`, `networkState`, `fileSize`, and `mimeType`, captured before cleanup resets the media element. These fields distinguish browser-reported failure classes; code 4 alone does not prove an unsupported codec, and a decode failure does not prove a corrupt file. No source URL or raw browser error message is added. Events without these fields cannot be classified.

### Worker load failures

A worker that fails before it ever answers is usually a stale build: the browser restored the tab from its cache or kept it open across deploys, and the build's hashed worker file is gone. The worker's owner (`StorageWorkerClient`) hands that failure to `reportWorkerLoadFailure(reason, error)`; callers such as the scratch recovery see `isWorkerLoadFailure(error)` and only warn. The chunk recovery decides: a newer deployed build reloads the tab (`reportChunkLoadRecovery`), otherwise `WorkerLoadRecovery` reports the error, so a real worker crash is never lost.

### Storage failure context

A storage failure carries where it happened, as categories only (`src/services/project/repository/storageDiagnostics.ts`): the backend operation (`read`, `stat`, `list`, `write`, `replace`, `remove`, `owner`, `locate`), the kind of target (`descriptor`, `commit`, `segment`, `view`, `artifact`, `artifact-manifest`, `cache`, `import`, `transport`, `folder`, `project-file`), the storage worker request and phase, and the browser's own error name (`InvalidStateError`, `NotFoundError`, ...) before it became a `RepositoryError`. The context rides on the error as `diagnosticContext` across the storage worker; the logger puts it, with the `RepositoryError` code, into the logged data (`data.context`, `data.code`), so a production report names it. Never a file name or a path. A read through a folder handle that went stale (folder removed and created again) is resolved once more from the root before it fails.

### Cancelled clip analysis

An explicitly cancelled clip/face analysis restores its prior analysis state and does not emit `ClipAnalyzer: Analysis failed` when the pending runtime rejects. The cancellation request remains logged. A runtime failure without a cancellation request still sets the error state and produces the error diagnostic; matching an AbortError name alone does not suppress it.

### Expected WebGPU teardown

Device-loss diagnostics include `expected`. WebGPUContext marks devices immediately before intentional destruction during teardown or a power-preference change. Only a marked device reporting reason `destroyed` is recorded as INFO; unmarked destruction and all other loss reasons remain ERROR. The marker is held weakly in runtime diagnostics state and survives development module reloads. Records without the marker cannot establish whether a device was intentionally destroyed.

Shader compilation diagnostics in the path tracer, strands, face cables, rod solver,
splat graph, terrain and flock pipelines use a shared guarded query. A rejected
`getCompilationInfo()` call (for example, `Instance dropped` after GPU loss) is
reported as a warning with the component, shader label and original reason instead
of escaping as an unhandled rejection. Actual shader compilation errors still log
their line/column; path-tracer reports also retain the source line. This prevents
secondary diagnostic failures; it does not repair the underlying GPU/driver loss.

### Rejected GPU adapter configurations

A rejected `requestAdapter()` configuration proceeds to the remaining platform fallbacks, just like a null adapter result, so a rejection never skips a potentially working default adapter or Android compatibility backend. Pending requests keep the 15-second deadline; timeouts and superseded initialization do not start extra requests. Missing WebGPU support or failure of every configuration remains a reported startup failure.

### Android adapter memory

On Android the adapter request order and deadline come from a per-device memory in localStorage (`ms.gpu.androidAdapter`, `src/engine/core/androidAdapterMemory.ts`), because a stalled request cannot be followed by a second one in the same start. The default order is core, then compatibility, with the 15-second deadline. After the core request stalled, the next start tries compatibility first; a device on which compatibility worked keeps that order; once both paths have stalled, the deadline drops to 6 seconds. A browser update starts fresh. The chosen order and reason are logged as a warning. On such a device the [phone editor](./Phone-Editor.md#android-start) opens the project before it starts the GPU.

After an adapter request timed out, the startup probe skips the WebGL adapter hint: creating a WebGL context while the GPU process is stuck would block the page for seconds. The diagnostics then carry `webglSkipped: 'adapter_timeout'` instead of `webgl` (`src/services/diagnostics/gpuStartupProbe.ts`).

### Optional credential storage recovery

YouTube credential database initialization retries the open once after an `AbortError` or Firefox's `UnknownError` (`RETRIED_OPEN_ERRORS`) before returning a failure. Security/access errors are not retried, and no credential write is replayed. Persistent open failure remains visible through the settings error log; a later load can try again. This handles transient database initialization, not browser storage denial or damaged ciphertext.

### Credential transaction lifetime

YouTube credential reads, writes and deletion wait for their IndexedDB transaction to finish and close the operation connection in a finally block. An aborted transaction is reported as failure even after its individual request succeeded. Encryption keys are read from durable storage for each operation rather than retained after a potentially failed write. First-use key selection uses one readwrite transaction: concurrent callers adopt the key already committed by another caller instead of overwriting it. No real credentials are included in diagnostic payloads.

### TFLite initialization severity

The exact standalone `INFO: Created TensorFlow Lite XNNPACK delegate for CPU.` line is retained as INFO even when received on console.error. Original console method metadata remains available. The production reporter uploads ERROR entries, so this informational line does not count as a runtime failure. Extra arguments, Error objects and other INFO-prefixed console errors are not downgraded.

### Expected refusals are warnings

A refusal the person is told about is a warning, not an error report: a second export while one still runs in the tab (`ExportSlotBusyError`, logged once by `FrameExporter` and as a warning by every export panel through `logExportFailure`), a phone sheet that a read-only tab refuses (the read-only notice, `noteCaughtEditRejection`; the assistant sheet still opens on the conversation shown), a guest asked to sign in on the start page, and a Direct model the server's Codex account cannot run (warning with model, profile and provider codes). Any other sheet failure stays an error and carries its reason in the message (`Sheet failed: <reason>`).

### Media file read-ahead

Media files are read through `FileBlobSource` (`src/services/mediaRuntime/fileBlobSource.ts`) instead of mediabunny's `BlobSource`. When a background read-ahead fails (file changed, moved or deleted on disk), it logs a warning with the error name and message instead of an unhandled rejection without a stack; the read that needs those bytes still fails with the real error.

### Export canvas removal

"Export canvas not initialized" carries what removed the canvas (`cleanup`, `reinit` by another session, `destroy`), how long ago, the caller's stack positions and whether the engine is exporting.

## Tests

Under `tests/unit/`: `logger.test.ts`, `appDiagnostics.test.ts`, `diagnosticContextPrivacy.test.ts`, `diagnosticReporterPrivacy.test.ts`, `diagnosticWritersSchema.test.ts`, `runtimeGpuLossDiagnostics.test.ts`, `shaderCompilationDiagnostics.test.ts`, `compositionVideoFailureDiagnostics.test.ts`, `compositionRendererNoSourceWarning.test.ts`, `clipAnalysisCancellation.test.ts`, `gpuStartupProbe.test.ts`, `phoneExportAndroidGpuStart.test.ts`, `youtubeCredentialInitialization.test.ts`, `youtubeCredentialTransactions.test.ts`, `serverFunctionDiagnostics.test.ts`, `prodErrorLedger.test.ts`, `exportSlotBusyReporting.test.ts`, `phoneSheetReadOnlyRejection.test.tsx`, `fileBlobSourceReadAhead.test.ts`, `ExportCanvasManager.test.ts`.

## Debugging

- Start in the console with `Logger.errors()` and `Logger.summary()`; turn on the module in question with `Logger.enable(...)`.
- For a reproducible snapshot use `getStats`, `getLogs` and `getRuntimeDiagnostics` through the bridge ([Agent debug tools](./Debugging-Agent-Tools.md)).
- For production errors start with `node scripts/prod-error-ledger.mjs` (above).
- A tab that shows "could not be loaded" or reloads after a deploy: [Chunk recovery and deploys](./Debugging-Recovery.md).
