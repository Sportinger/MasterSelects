[Back to Export](./Export.md)

# Fast and Precise export: inside

For developers and agents. How the browser export reads, renders and encodes frames. User docs: [Export](./Export.md). Formats and the panel: [Export internals](./Export-Internals.md).

## Process

### WebCodecs / HTMLVideo

1. Prepare clips and runtimes for the selected export mode.
2. Seek all clips to each export time.
3. Build layers for that frame. Export layers carry the same transform as the preview, including
   the clip anchor (pivot); anchored 3D clips such as splats therefore render in the same place.
4. Render procedural motion shapes, nested compositions, transitions, and supported 3D assets, then composite through the GPU engine.
5. Capture a `VideoFrame` from the export canvas when possible, otherwise fall back to pixel readback.
6. Encode and mux the file.

Baked Datamosh transitions are prepared as ordinary project-backed video media before frame rendering. Preview and export therefore consume the same cached codec artifact; export does not run the I-frame-removal bake again. Isolated source renders used by the baker stage detached HTML video frames through a canvas before WebGPU import so a newly sought frame cannot collapse into a repeated source column.

WebCodecs decoder startup submits a bounded search window of up to 32 samples before waiting for delayed initial output. It does not insert a separate output wait after each small startup chunk; normal decoding still waits for its target, and end-of-source decoding still drains the decoder. This supports hardware decoders that briefly report an empty queue before delivering their first frame.

### FFmpeg

1. Render each frame through the GPU engine.
2. Read pixels from the GPU.
3. Write frames into the bounded segment buffer; every full buffer is encoded into a compressed segment.
4. Extract audio if enabled and the selected output supports audio.
5. Join the segments (stream copy, or the GIF palette pass) and mux the audio.

### Limitation

- Neither path is background rendering. Both depend on the current browser session.

### Browser Export Debugging

When export fails in the UI, reproduce the same browser-side path through the dev bridge before changing exporter code:

```powershell
$token = Get-Content -Path .ai-bridge-token -Raw
$headers = @{ Authorization = "Bearer $token"; 'Content-Type' = 'application/json' }
$body = @{ tool = 'debugExport'; args = @{ includeAudio = $true; exportMode = 'fast'; download = $false; maxRuntimeMs = 25000 } } | ConvertTo-Json -Depth 6
Invoke-RestMethod -Uri 'http://localhost:5173/api/ai-tools' -Method Post -Headers $headers -Body $body
```

`debugExport` calls `FrameExporter` in the active browser tab and returns blob metadata, sampled progress, engine readiness before/after, and recent Export/WebGPU logs. It intentionally does not download unless `download = $true`. Use `maxRuntimeMs` to cancel cleanly before a long bridge request appears hung.

Interpret the result as follows:

- Blob `size > 0`: browser export works; debug UI download/progress/preset handling next.
- `WebGPU device lost during export` plus broken `getStats` fields such as `renderLoop.isRunning=false`, `renderDispatcher=null`, or `targetCanvasCount=0`: hard-reload the browser tab or call `reloadApp`, then retest.
- Video-only timelines should skip audio work even if `includeAudio = $true`; a long "Rendering audio" phase usually points at audio-range detection.

## Browser export

`FrameExporter` is used for both the WebCodecs and HTMLVideo export methods.

Canvas-backed sources such as text, solids, Lottie, and Rive are re-rendered for every export frame before capture, so the exported frame matches the current timeline time instead of reusing a stale first-frame texture. Motion shape clips are built as `motion` layer sources and rendered by the WebGPU motion renderer at export frame time before compositing.

### Fast Mode

- Source preparation tries project handles, project RAW paths, original media handles,
  media Files and clip Files in order until it actually reads nonempty bytes. A File
  returned by a handle can still fail later with `NotReadableError`; that failure
  continues to the next file candidate before trying URLs. URL fallback includes the
  video's `currentSrc`, skips duplicate URLs and rejects HTTP errors and empty bodies.
  Failures remain logged. If every source is unavailable, export still fails explicitly;
  this cannot reconstruct missing or revoked media. Clips sharing a source reuse one
  preparation read per export run.
- A source file that changed on disk after it was imported (still being copied or written,
  replaced, re-encoded) cannot be read any more: Chromium refuses even its first bytes
  (`NotReadableError`). FAST export then says so and asks to import or relink the file,
  instead of "Try PRECISE mode", which reads the same file and fails the same way.
- Sources of 512 MB and more are read on demand instead of whole. Chromium cannot read a
  file of several GB into one ArrayBuffer (`NotReadableError`); a 4.5 GB phone recording
  used to stop FAST export with "Could not load file data". FAST export reads only the
  top-level box headers and the `ftyp`/`moov` boxes, then fetches sample bytes window by
  window as the decoder consumes them: 8 MB read-ahead, at most 256 MB held per clip,
  older bytes dropped and read again if a keyframe restart needs them. Samples beyond
  4 GiB (64-bit `co64` offsets) work the same way. A fragmented MP4 keeps its sample
  tables in `moof` boxes and falls back to the whole-file read; if that fails too, the
  error names the file size and the reason. Code: `src/engine/webcodecs/fileSampleData.ts`,
  `loadMp4FileOnDemand()` in `mp4DemuxLoader.ts`, `clipPreparation/fastSourceLoading.ts`.
  Nightly journey: `tests/playwright/nightly/export/large-source-fast-export.spec.ts`
  (generates a source above 4 GiB, or uses `MASTERSELECTS_LARGE_VIDEO_FIXTURE`).
- Export canvas capture snapshots the submitted GPU image immediately, without a per-frame `queue.onSubmittedWorkDone()` round trip. The retained `VideoFrame` remains valid if canvas cleanup happens afterward; capture does not read a nullable canvas field after yielding.
- A canvas capture failure still permits pixel readback, but disables repeated direct-capture attempts only for that export canvas. Initializing a new export retries the direct path.
- `tests/browser/export-canvas-probe.html` is a dev-only synthetic WebGPU check: it compares immediate/waited capture, verifies alternating frame pixels, encodes H.264, and reproduces the former cleanup race without changing a project. Its timings are not whole-editor export benchmarks.
- Uses WebCodecs sequential decoding for a single clip.
- FAST export resolves the requested time to a source sample, waits for that exact decoded frame, and fails if it stays unavailable instead of silently substituting a buffered neighbor. The Windows beta harness verifies the complete exported frame sequence with independently decoded frame counters.
- When a decoder withholds the exact frame past the first rolling window, FAST export submits a bounded number of later samples while releasing older buffered frames. This lets reordered frames arrive without accepting a neighboring frame in the output.
- Repeated source-time jumps, such as frames from a sped-up or speed-ramped clip, continue decoding from the current cursor and discard skipped outputs. A forward jump restarts at a keyframe only when a keyframe lies inside the gap, so skipping is cheaper than decoding through it.
- Speed ramps: FAST export tracks the source stride between requested frames, decodes the predicted next frame in the background, and immediately closes decoded frames that fall between predicted requests. Hardware decoders therefore keep free output surfaces. If a decelerating ramp requests a frame that was closed, export restarts from the preceding keyframe for that frame.
- Decoder backpressure waits for decoder progress events instead of fixed sleeps. If a hardware decoder holds reordered samples and its queue stops draining, export submits more input instead of waiting for a timeout.
- A hardware decoder with only a few output surfaces (Android) sets how many decoded frames export keeps open: see [Decoder surface budget](#decoder-surface-budget).
- Regular multi-clip exports use source-shared sequential WebCodecs decoders; nested-composition video clips use `ParallelDecodeManager`.
- In parallel exports, speed-keyframed and transition-mapped clips prefetch at their mapped source time and retire old frames using that same time. They do not first seek to the clip's constant-speed time.
- Every FAST path picks the source frame for a requested time with one rule (`parallelDecode/presentationFrame.ts`). A reversed clip asks for the time 10 µs before a frame boundary, so it shows frame 119 − N of a 120-frame source, not 120 − N.
- Constant-rate media is matched on its nominal frame grid. An MP4 stores timestamps in its timescale, and a coarse one (1/1000, 1/600) moves a 30 fps frame start up to half a tick (500 µs) away from k/30, to either side of a request. Phone muxers (Android MediaMuxer at 1/90000 or 1/1000000) also store each frame up to a few milliseconds off k/30. The grid's frame duration is derived from the samples and snapped to an integer, half-integer (7.5, 12.5 fps) or 1000/1001 rate. The grid is used when every timestamp lies within a quarter frame of it, or within the container's rounding when the tick is coarser (240 fps at 1/600); dropped frames are allowed. When several rates fit a short clip, the one whose timestamps do not drift wins. A request goes to its nominal frame and is looked up in the middle of that frame. Before this, a 1/1000 file exported every third frame twice, and jittered phone footage showed the previous frame for about a quarter of all frames.
- Media without a grid (real VFR) takes the sample nearest to the request. Only when that sample starts 2–20 µs after the request (beyond the container's rounding), the request means "just before this boundary" and the previous sample is shown.
- Parallel exports count a frame as ready only when exactly that frame is buffered. If it is not, they wait, flush frames the decoder holds back, then re-decode. Before, a buffered neighbour within three frames counted as ready, so with about a dozen layers and the 8-decoder pool some layers showed the previous frame. Recycling a pool decoder resumes after the newest buffered frame. A clip that walks its source backward prunes and evicts the frames it has already passed.
- If the exact frame still does not arrive, a neighbour within the lookup window stands in. The run's diagnostics count it as a `previousFrameFallbacks` entry with `reason: 'neighbour-frame'`. The per-time and the per-clip source-time prefetch share this wait (`waitForExactBufferedFrame`). A single sample that never decodes therefore no longer stops the export. The export fails only when no frame is buffered nearby. For a reversed clip, a full frame buffer evicts the end farthest from the target, never the frame that just arrived.
- Preview resolution updates pause during export. Each export frame rechecks its render host dimensions before rendering so an intervening preview resize cannot produce readback pixels at the wrong size.
- Parses source media with MP4Box, so it reads MP4 and MOV (ISO-BMFF) files. Other containers
  (WebM/Matroska, AVI, MPEG-TS, MPEG-PS, Ogg, MP3) are recognised before parsing
  (`clipPreparation/fastSourceContainer.ts`), and a source the parser cannot read fails the same
  way. The export then continues in PRECISE mode by itself (`FrameExporter.export`, logged as a
  warning), because the browser's own decoder usually reads what MP4Box cannot. It used to stop
  with "Try PRECISE mode" and make the person start over. The Playwright journeys in
  `tests/playwright/export/fast/` check Fast export frame by frame (codecs, range, 1080p60, A/V
  sync, B-frame, HEVC, long-GOP, VFR, rotated, alpha and audio sources).
- Decode and buffer failures remain in the selected workflow. Errors are logged and surfaced; only a source that MP4Box cannot read switches the export to PRECISE mode.

### Precise Mode

Nested preview and export account for each composition wrapper's start time and trim when seeking deeper video sources.

- Uses detached `HTMLVideoElement` instances and browser seeking. Seeks go slightly inside the source frame (`htmlVideoFrameSeekTime`, the same rule as the paused preview): a seek to exactly k/fps can present frame k-1, and at 30 fps every third exported frame used to repeat the one before it. WebM and MKV sources get their rate from the file (`matroskaFrameRate.ts`, at import and for older media at export), because the browser reports none.
- Prepares nested video sources for the selected export range and parent trims. Ordinary forward 1x composition branches skip unused descendants; retimed or transition-driven branches keep conservative preparation. Composition wrappers do not consume video decoders.
- If a required video cannot be admitted within the media budget, preparation reports the failure before rendering.
- A seek that exceeds its 2-second budget waits briefly for the frame. If the frame then decoded, it is logged at info; if not, the warning says the exported frame repeats the previously decoded frame, and the run's diagnostics (`debugExport` → `exportStats.*.seeks`) count `timeouts` and `previousFrameFallbacks` with sample times and clips. The export finish logs one summary warning when any frame repeated.
- Waits for ready state and a fresh frame before capture. A temporarily unavailable nested source triggers the export readiness retry; an older preview composition texture is never accepted as the current export frame.
- Is slower than fast mode, but it is the explicit compatibility choice for difficult files or timing cases.
- Streamed LOD splats (`*.lod.zip`) choose their chunks while a frame is drawn. Before each frame
  the export waits (up to 30 s, then logs a warning) until every chunk the previous frame asked
  for is resident, so detail trails the export camera by one nearly identical frame.

### Opaque preview/export parity

WebCodecs and HTMLVideo video exports preserve the compositor's displayed RGB when
using GPU readback (including the Linux canvas-capture fallback). Ordinary output
sets alpha to opaque before publishing the export preview or passing pixels to the
encoder, matching the normal preview output shader. Partially transparent dust,
soft glows and thin strands are therefore not multiplied by their coverage a
second time. Stacked-alpha output keeps its separate coverage plane, and image or
native-alpha consumers retain their existing readback contract.

### Cancelling while a frame decodes

Cancel can arrive while a FAST frame is still waiting for the decoder (for example
during a decode-window restart). Teardown then removes the decoder and the waiting
frame fails ("FAST export decoder missing during waitForBufferedTarget"). Once the
export was cancelled, such a failure ends the run as cancelled, with an info log,
not as an export error.

### Audio export cancellation

Cancelling while the browser audio encoder flushes returns a cancelled run without
an export error banner or duplicate runtime error reports. An `AbortError` is only
treated as cancellation when this pipeline received an explicit cancel request;
unexpected encoder failures still propagate. Encoders are also released when
cancellation arrives during initialization or encoding fails.

## Decoder loss while awaiting a frame

FAST export includes the final exact-frame wait in its bounded decoder recovery. If the browser loses the decoder after samples were submitted, export recreates it and restarts from the preceding keyframe once. It still requires the exact source frame; a missing frame or failed recreation produces an explicit failure instead of substituting a neighboring frame or retrying indefinitely.

Export submissions retain exclusive ownership until the runner and its cleanup settle. Same-tick duplicate starts and restart attempts during cancellation are ignored; cancellation leaves the timeline export lock in place until cleanup finishes. A later export can start normally after completion or failure.

## Decoder surface budget

A hardware video decoder on Android (MediaCodec behind Chrome's `VideoDecoder`) owns a small pool
of output surfaces. Every decoded `VideoFrame` the page has not closed keeps one. FAST export used
to keep up to six frames open per source: one behind the shown frame, the shown frame and four
decoded ahead. On a phone whose decoder hands out fewer, the decoder kept its queued samples and
emitted nothing until the export closed a frame. The export instead waited for each frame until a
time limit ran out: 1.2 s for the frame, up to 2 s per queued sample, and the foreground seek
waited for the background decode-ahead.

Chrome 155 on a Pixel 10 Pro hands out four open H.264 frames at 1080x1920. There, every third
frame of a 1080x1920 phone clip waited about 8.8 s (`Slow export frame`, almost all of it
`seekMs`), about 2.9 s per frame. The real-device journey D6 reached its 17-minute limit after
232 of 420 frames. Another export of the same project failed with "FAST export could not decode
frame": five frames held, 87 samples queued in the decoder.

FAST export now notices such a stall: samples are pending, the decoder has put out nothing for
100 ms, and the export holds decoded frames. This counts only once the decoder has put out a frame
since it was configured; a hardware decoder starting up after a keyframe restart is slow, not out
of surfaces. During a foreground seek the export closes every frame more than half a frame before
the requested one; the shown frame was already rendered. In the background it closes only frames
behind the shown one, and when nothing may be closed the background decode-ahead ends at once
instead of waiting. The flush at the end of a source waits the same way: a decoder without a free
surface cannot emit its last frames, so the flush used to wait 4 s plus a 2 s queue drain.

The number of frames held at the stall, at least two, is the decoder's surface budget for the rest
of the export. Keeping a frame behind, decoding ahead and starting a background window all stay
within it: the shown frame plus one decoded ahead always fit, and a frame behind is kept only if a
surface is left for it. One stall per source and export teaches the budget; after that the decoder
always has a surface for the next frame. A desktop decoder with a large pool never stalls and keeps
the full window.

Three rules keep the requested frame safe when the export holds few frames:

- Frame timestamps are whole microseconds, a requested time is not (1/30 s is 33333.33 µs). Every
  limit that closes or discards frames before a request therefore keeps half a frame of slack. A
  strict "before" closed the requested frame itself, and a keyframe restart at a trimmed cut,
  with no frame kept behind, discarded it.
- An empty buffer with the request behind the decode cursor counts as a backward jump only when
  the decoder already put that frame out (`missingFrameRestartReason` in
  `exportSamplePlanning.ts`). After a stall released every held frame, the request is still
  queued in the decoder. A frame the decoder never puts out (a lost output) still gets one
  keyframe restart before the export fails.
- During a foreground seek the background decode-ahead schedules nothing, and every decode window
  skips samples another window submitted while it waited. No sample is decoded twice, so no twin
  replaces a frame that is being rendered.

Code: `src/engine/webCodecsExport/exportSurfaceBudget.ts`, the stall check in
`exportDecoderPump.ts`, the release in `WebCodecsExportMode.ts`.

The export diagnostics (`debugExport` / `getStats`, and `window.__MS_EXPORT_DIAGNOSTICS__` for a
remote-debugged phone) report the decoder work of a run under `decoder`: samples submitted,
frames buffered and discarded, keyframe restarts and their reasons, time spent waiting for queue
drain (`backpressureWaitMs`) and for output (`outputWaitMs`, `outputWaitTimeouts`), the most frames
held at once, `surfaceStalls` and the learnt `surfaceBudget`. The window copy holds numbers only,
no clip names or ids.

Tests:

- `tests/unit/webCodecsExportSurfacePool.test.ts` exports 45 frames on a mock decoder with 2 to 5
  surfaces and Chrome's whole-microsecond timestamps: every frame exact, no shown frame closed
  while it is rendered, one stall, the budget equal to the pool. It also covers the end of the
  source, a slow first output and a cut that restarts at a keyframe. Before the fix, 3 surfaces
  took 239 s for these 45 frames.
- The phone journey `tests/playwright/mobile/m3-export-decoder-surfaces.spec.ts` replaces
  `window.VideoDecoder` with an Android decoder model (`tests/playwright/fixtures/androidDecoderModel.ts`,
  four surfaces) for the export of a 2 s 1080x1920 phone recording under 4x CPU throttling. It
  judges the share of the export spent seeking and every exported frame. On the code before the
  fix it failed with 92 % of 85 s spent seeking (slowest frame 15 s); with the fix the export takes
  about 5 s with 1-7 % seeking.
- The real-device journey D6 (`tests/playwright/README.md`, "Real device") records the same
  diagnostics on the phone. On the Pixel 10 Pro it now exports the 420 frames of its 14 s edit in
  15 s, every frame exact, with one stall and one keyframe restart at the cut.

## Encoder allocation during preparation

Video export checks codec support and selects the audio format before preparation, but allocates the video encoder only when the first RGBA or zero-copy frame is ready. Slow source loading, audio rendering, and asset preparation therefore do not hold an idle video codec that the browser can reclaim. Cancellation during preparation discards the pending encoder and muxer. This does not restore inaccessible source files.

Chrome takes a hardware encoder away from a background tab that gave it no work for 90 seconds ("Codec reclaimed due to inactivity"). While an export waits for a slow frame, the encoder is therefore flushed every 15 seconds (`encoderReclaimGuard.ts`), which counts as work and hands out the frames it holds. If the browser takes it anyway, the export continues with a new encoder at a key frame. It stops with a message only when frames were lost inside the old encoder or the new one writes a different stream header.

On desktop Linux, WebCodecs export captures compositor pixels by GPU readback.
This avoids silently black frames from GPU-canvas capture on Mesa, and supports
stacked alpha (RGB above alpha-as-luma). Rendering remains on WebGPU; readback
adds a GPU-to-CPU copy.

Export diagnostics retain the latest runner phase and ten-percent progress bucket
under an ephemeral operation ID. The Cancel button and a runner returning no
output are separate observed signals. Tab visibility/pagehide records remain
nonterminal observations. See [Product analytics](Product-Analytics.md#operation-traces-and-observed-interruptions)
for privacy, delivery limits, and interpretation of incomplete runs.
