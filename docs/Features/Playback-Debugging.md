# Playback debugging

For developers and agents. Overview: [Debugging and logging](./Debugging.md).

A targeted workflow for preview stalls, scrub freezes, decode drift and render-path mismatches.

## Architecture

Playback bugs in MasterSelects usually span three layers at once:

- media readiness and browser decode state
- render-loop and target scheduling state
- timeline-to-preview sync and cache behavior

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 130" role="img" aria-labelledby="playback-debug-title">
<title id="playback-debug-title">Three layers of a playback bug and where to read them: media readiness and decode state in __WC_PIPELINE__ and __VF_PIPELINE__, render-loop and target scheduling in __FRAME_PHASES__ and getStats, timeline-to-preview sync and caches in __PLAYBACK_HEALTH__ and getPlaybackTrace.</title>
<rect class="docs-diagram-clip" x="10" y="10" width="300" height="32" rx="6" />
<text x="160" y="31" text-anchor="middle">media readiness, browser decode</text>
<rect class="docs-diagram-clip" x="10" y="50" width="300" height="32" rx="6" />
<text x="160" y="71" text-anchor="middle">render loop, target scheduling</text>
<rect class="docs-diagram-clip" x="10" y="90" width="300" height="32" rx="6" />
<text x="160" y="111" text-anchor="middle">timeline-to-preview sync, caches</text>
<rect class="docs-diagram-lane" x="400" y="10" width="350" height="32" rx="4" />
<text x="575" y="31" text-anchor="middle">__WC_PIPELINE__, __VF_PIPELINE__</text>
<rect class="docs-diagram-lane" x="400" y="50" width="350" height="32" rx="4" />
<text x="575" y="71" text-anchor="middle">__FRAME_PHASES__, getStats</text>
<rect class="docs-diagram-lane" x="400" y="90" width="350" height="32" rx="4" />
<text x="575" y="111" text-anchor="middle">__PLAYBACK_HEALTH__, getPlaybackTrace</text>
<path d="M310 26 L396 26" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M310 66 L396 66" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M310 106 L396 106" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>A rough map: read all three before deciding where a playback bug lives.</figcaption>
</figure>

### Browser surfaces

These globals are the fastest way to inspect the live playback path:

- `window.__WC_PIPELINE__` for WebCodecs events, seeks, stalls, and aggregate counters
- `window.__VF_PIPELINE__` for HTML video / VideoFrame fallback events
- `window.__PLAYBACK_HEALTH__` for health state, anomalies, active video status, and recovery helpers
- `window.__FRAME_PHASES__` for per-frame phase timelines and summaries
- `window.Logger` for buffered module logs and redacted summaries

Useful console setup:

```javascript
Logger.enable('WebCodecsPlayer,PlaybackHealth,LayerCollector')
Logger.enable('VideoSyncManager,ParallelDecode,RenderLoop')
Logger.setLevel('DEBUG')
```

Additional shortcuts:

```javascript
Logger.search('device')
Logger.errors()
Logger.dump(50)
Logger.summary()
```

### AI bridge tools

When the development bridge is available, prefer the structured tools:

- `getStats`
- `getStatsHistory`
- `getAudioDiagnostics`
- `getLogs`
- `getPlaybackTrace`
- `getRuntimeDiagnostics`
- `purgePlaybackPath`
- `samplePlaybackFramePacing`
- `simulateScrub`
- `simulatePlayback`
- `simulatePlaybackPath`
- `getClipDetails`
- `reloadApp`

The most useful payload for real playback bugs is usually:

1. `getStats`
2. `getPlaybackTrace`
3. `getLogs` filtered to playback modules

For crackling, pops, or dropouts during audible playback, capture `getAudioDiagnostics` during the noise. It reports per-element ready/buffer state, approximate source-time drift, Web Audio context latency/state, routing graph state, and recent `audio_drift` / `audio_drift_correct` events.

### Signals to watch

These fields are the highest-signal indicators across trace, stats, and simulation results:

- `stalePreviewWhileTargetMoved`
- `decoderResets`
- `previewFreezeEvents`
- `previewPathCounts` entries such as `empty-hold`, `paused-empty-hold`, and `target-empty-hold`
- `driftSeconds`
- `getAudioDiagnostics.events.correctionMs`
- `getAudioDiagnostics.mediaElements[].buffered.bufferedAheadSeconds`
- `getAudioDiagnostics.routing.context.baseLatencyMs`
- `firstPreviewUpdateMs`
- `FRAME_STALL`
- `SEEK_STUCK`
- `HIGH_DROP_RATE`
- `GPU_SURFACE_COLD`

If the preview is black after reload, also confirm the browser media element is actually ready. A valid render path with a cold or unready surface still produces empty frames.

### Cadence measurement across pauses

Render-loop cadence samples compare successful presentations only while playback,
scrubbing, or continuous rendering requires frames and the tab is visible.
Pausing or changing visibility resets that comparison baseline. The first frame
after resuming is not compared against a frame shown minutes earlier. Paused
preview refreshes therefore do not inflate playback drop counts. This concerns
measurement only; it says nothing about the cause of slow playback.

## Key files

| File | Role |
|---|---|
| `src/services/playbackHealthMonitor.ts` | health, anomalies, recovery |
| `src/services/playbackDebugStats.ts` | stats for `getStats` |
| `src/services/framePhaseMonitor.ts` | per-frame phases |
| `src/services/wcPipelineMonitor.ts`, `vfPipelineMonitor.ts` | pipeline events |
| `src/engine/render/dispatcher/previewCompositeHold.ts` | paused seek hold |
| `src/components/preview/Preview.tsx`, `SourceMonitor.tsx` | preview surfaces |
| `src/services/aiTools/bridge.ts` | bridge tools |
| `src/services/nativeHelper/NativeHelperClient.ts` | Native Helper decode path |

## Contracts and invariants

- For a transition that starts before the cut, the incoming decoder warms at the first transition frame. Alternating seeks between that frame and the clip in-point indicate competing warmups. Both clips play continuously while source frames are available. Only missing footage requires a held edge frame.

- The main preview keeps one GPU submission in flight and coalesces newer playback or scrub requests; export and RAM preview keep exact-frame sequencing ([Scrub freezes](#scrub-freezes-or-delayed-updates)).
- Playback preview is locked to the composition frame rate; layer target times are quantized to composition frames.
- On a paused jump onto another clip the previous clip's picture is never a stand-in.
- Only live handles count toward the runtime budget.
- Cadence samples compare presentations only while frames are wanted and the tab is visible.
- Animated values keep updating, including changes made in Nodes, without rebuilding unchanged parameter controls on each playhead tick.

## Tests

Under `tests/unit/`: `playbackHealthMonitor.test.ts`, `playbackHealthVisibleClips.test.ts`, `playbackDebugStats.test.ts`, `framePhaseMonitor.test.ts`, `previewCompositeHold.test.ts`, `frameReadiness.test.ts`, `runtimeAdmissionWarning.test.ts`, `videoSyncPausedSettle.test.ts`, `videoSyncPlaybackStopPause.test.ts`, `previewGpuBackpressure.test.ts`.

## Debugging

### What to use first

Use the browser monitors and AI bridge tools together instead of guessing from the UI.

For an inspector-dependent slowdown, compare ten seconds of playback with the
same effect enabled and its controls expanded versus collapsed. Use
`samplePlaybackFramePacing` for whole-page frame gaps and long animation-frame
attribution: render-loop CPU timings alone omit React work triggered by playhead
updates. Raw video callbacks and render counts also do not prove a temporal
effect produced new images; inspect `getStats().slitScanPlayback` alongside them.
Keep graph discovery tied to authored effect changes and avoid rebuilding
unchanged parameter controls on every playhead tick. Animated values must still
update, including changes made in Nodes.

### Minimal repro routine

1. Reload the app.
2. Reproduce once without changing settings.
3. Capture `getStats`.
4. Capture `getPlaybackTrace`.
5. Enable targeted logger modules and reproduce again.
6. Compare whether the issue happens on the main preview, source monitor, and popup output.

This isolates whether the problem is in decode, render scheduling, target routing, or overlay state.

### Black preview or black Source Monitor

- Check browser media `readyState` first.
- Check `getStats.decoder` and `playback.pipeline`: the active path can be full WebCodecs, HTML video / VideoFrame (including cache variants), Native Helper, or ParallelDecode.
- If external texture import fails, inspect the media readiness and the recorded GPU/runtime diagnostics before assuming a browser-specific fallback.
- A warning `refused by the runtime budget` names the unit, its usage and its limit: the clip got no media element or decoder and stays dark or silent. Only live handles count toward that budget, so a long cut of bound clips does not fill it; check what else holds resources when the warning appears.

### Scrub freezes or delayed updates

Main preview rendering allows one GPU submission to finish before admitting the
next frame. Repeated playback or scrub requests are coalesced; completion requests
a fresh render of the current playhead instead of retaining old layers or times.
This bounds queued work when an expensive GPU pass runs slower than the timeline
and prevents a burst of stale images after releasing the playhead. Export and RAM
preview generation retain exact-frame sequencing. GPU loss uses normal device
recovery rather than waking a failed queue. This limits latency, not shader cost.

- Inspect `previewFreezeEvents` and `firstPreviewUpdateMs`.
- Check whether RAM preview is stale while the target moved.
- Confirm whether the render loop is idle and requires restarting.

### Paused preview shows a neighbouring frame

The playhead moved (frame step, ruler, `setPlayhead`, pause) but the preview shows the frame
before or after it:

- In `__VF_PIPELINE__.events()` look for `vf_seek_wrong_frame` (a frame-exact seek presented
  another frame, e.g. unusual container timestamps), and compare `vf_preview_frame`
  `targetTimeMs` with `displayedTimeMs`: on a correct paused frame both lie in the same source frame.
- `vf_stop_resync` after a pause is the frame-exact seek of the frozen video onto the playhead's
  frame (`offsetMs`: how far its clock was off); the playhead itself never moves after the pause.
- A paused render request is presented at display cadence; a delay of about 250 ms between
  `vf_seek_done` and the next `vf_preview_frame` points at a dropped render request.
- Background: [Frame-exact paused preview](./Preview-Frame-Internals.md#frame-exact-paused-preview).

### Paused preview goes black after a jump

- A jump inside the same clip keeps the previous picture; `previewPathCounts` shows
  `paused-seek-hold` while the decoder searches the target frame. `getRenderDispatcherDebugSnapshot()`
  carries `pausedSeekHold` (clips, `heldMs`, `timedOut`) and `timelineTimeSeconds` of the drawn frame.
- Black after a jump onto another clip is intended until that clip has its frame: the previous
  clip's picture is never a stand-in.
- A warning `Paused seek: the decoder has not delivered the target frame` after 4 s
  (`PAUSED_SEEK_HOLD_WARN_MS`) points at the decoder or the media element, not at the preview.
- `captureFrame` returns `frameReady`; `ready: false` names the missing clips and why.
- The old picture or black stays although `seeked` fired: the decoder has not presented the frame
  yet. `Logger.enable('PresentedVideoFrames')` shows refused copies (`Not caching a copy the
  decoder has not presented yet`). Before the fix such copies landed in the scrub cache as the
  target frame (path `not-ready-scrub-cache` with the target time while `seeking` was still true).

### Drift during playback

- Check `driftSeconds`, handoff events, and active anomaly flags.
- Compare the active decoder/pipeline with the WebCodecs and VF event streams to see where sync diverged.
- Verify whether the issue is clip-specific with `getClipDetails`.

### Source fps higher than composition fps

- Playback preview is visually locked to the active composition frame rate. A 60 fps video in a 30 fps composition should show about 30 render/preview updates per second, not every decoded source frame.
- `samplePlaybackFramePacing` may still report the browser media element advancing at the source cadence through `videoQuality` / video frame callbacks. Use `renderLoop.renderCountDelta`, `stats.fps`, `stats.targetFps`, `playback.previewUpdateFps`, and `visualTargetFps` to confirm the visible composition cadence.
- During playback, the HTML media clock stays continuous to avoid per-frame seeking; visual layer target times are quantized to composition frames for cache/provider selection and deterministic preview presentation.
- Full WebCodecs playback is disabled by the default feature flag, but can be enabled through the persisted settings toggle; it disables the HTML preview fallback.

### Export looks fine but the preview is wrong

- Compare target routing and render-target state in `getStats`.
- Confirm the issue is not limited to a popup output or independent preview target.
- Check whether cached hold frames or fallback frames are masking a decode problem.
