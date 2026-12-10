# GPU engine

For developers and agents. User docs: [Preview](./Preview.md) · [When an export goes wrong](./Export-Problems.md).

The WebGPU engine renders the preview, the output windows, slices, RAM preview and export frames, and runs the GPU scopes. `WebGPUEngine` is a thin facade over these subsystems: it owns WebGPU context setup, texture and cache managers, the render loop, the render dispatcher, output windows and the export canvas.

> **Linux/Mesa:** GPU-accelerated canvas, worker `OffscreenCanvas`, and WebGPU
> paths fail silently on open-source Mesa drivers. Before changing any
> canvas/GPU code, read [Linux / Mesa GPU](./Linux-Mesa-GPU.md).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-labelledby="gpu-engine-path-title">
<title id="gpu-engine-path-title">Render path: useEngine initialises WebGPUEngine; RenderLoop calls RenderDispatcher each frame; the dispatcher imports textures, composites layers with effects, renders nested compositions and writes through OutputPipeline and SlicePipeline to preview canvases, output windows or the export canvas.</title>
<rect class="docs-diagram-clip" x="10" y="45" width="120" height="50" rx="6" />
<text x="70" y="66" text-anchor="middle">WebGPUEngine</text>
<text x="70" y="83" text-anchor="middle">context, managers</text>
<rect class="docs-diagram-clip" x="160" y="45" width="110" height="50" rx="6" />
<text x="215" y="66" text-anchor="middle">RenderLoop</text>
<text x="215" y="83" text-anchor="middle">RAF, idle, watchdog</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="300" y="45" width="140" height="50" rx="6" />
<text x="370" y="66" text-anchor="middle">RenderDispatcher</text>
<text x="370" y="83" text-anchor="middle">textures, fallbacks</text>
<rect class="docs-diagram-clip" x="470" y="45" width="120" height="50" rx="6" />
<text x="530" y="66" text-anchor="middle">Compositor</text>
<text x="530" y="83" text-anchor="middle">effects, nested</text>
<rect class="docs-diagram-lane" x="620" y="10" width="130" height="36" rx="4" />
<text x="685" y="33" text-anchor="middle">preview canvases</text>
<rect class="docs-diagram-lane" x="620" y="56" width="130" height="36" rx="4" />
<text x="685" y="79" text-anchor="middle">output, slices</text>
<rect class="docs-diagram-lane" x="620" y="102" width="130" height="36" rx="4" />
<text x="685" y="125" text-anchor="middle">export canvas</text>
<path d="M130 70 L156 70" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M270 70 L296 70" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M440 70 L466 70" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M590 64 L616 30" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M590 72 L616 74" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M590 80 L616 118" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>OutputPipeline and SlicePipeline write the composite to every target; export renders the same path into its own canvas.</figcaption>
</figure>

The engine supports:

- Main preview rendering
- Independent preview targets
- Popup output windows
- Sliced output / corner-pin rendering
- RAM preview and scrubbing caches
- Zero-copy export frames when the export canvas path is available
- CPU readback as a fallback path
- Waveform, histogram, and vectorscope GPU panels
- Native 3D scene (`use3DLayers`) and Gaussian-splat composition

### Core pieces

- `WebGPUContext` handles adapter/device setup and device-loss recovery.
- `RenderLoop` runs the RAF loop, idle detection, scrub limiting, and watchdog recovery.
  - **Heavy paused renders run after the paint.** Once a paused render has cost 25 ms or more of main-thread time (within the last second), the next paused renders run in a task right after the frame's paint instead of inside the animation-frame callback. Panels and controls moved in that frame (the MIDI Controller picture) paint without waiting for the render, and render requests made later in the same frame (the MIDI parameter frame) join that render instead of waiting a frame. If MIDI arrived after the frame callbacks, the render yields once so its controls paint first (`src/services/render/editorInputActivity.ts`). Playback, scrubbing and cheap renders stay inside the frame.
- `RenderDispatcher` handles per-frame texture import, compositing, output, and preview fallbacks.
- `RenderTargetManager` owns ping/pong compositing buffers plus independent preview buffers.
- `TextureManager` and `MaskTextureManager` manage image/video/mask textures.
- `CacheManager` owns scrubbing cache, composite RAM preview cache, and GPU frame cache.
- `ExportCanvasManager` owns the export OffscreenCanvas and stacked-alpha mode.

Runtime state:

- The engine keeps a unified `Map` of target canvases.
- Preview canvases and output windows are reconfigured after device restore.
- HMR reuses the engine singleton when possible.

### Initialization failures and device recovery

Startup distinguishes missing WebGPU, an unavailable adapter, adapter/device
request timeouts, and renderer-resource failures. The preview displays the
specific failure instead of describing every failure as incompatible hardware.
A timed-out request can still be pending inside the browser, so recovery does
not queue additional requests behind it. Late GPU devices are destroyed.

When the browser has no WebGPU interface at all (`'gpu' in navigator` is false), no reload, setting or
driver helps, so the preview says *This browser has no WebGPU* with the one step that does, chosen in
`src/utils/missingWebGpu.ts`:

| Browser | Advice |
|---|---|
| Browser inside an app (Instagram, Telegram, WhatsApp, TikTok …) | Open the page in the normal browser. |
| iPhone and iPad (every browser there is WebKit) | WebGPU comes with iOS and iPadOS 26: update the system. |
| Safari on a Mac | Safari has WebGPU from macOS 26 on (older macOS lacks `navigator.gpu`, WebKit bug 299237); otherwise a current Chrome or Edge. |
| Chrome or Edge without the interface | Update it, or a current Chrome or Edge. |
| Firefox and others | A current Chrome or Edge. |

Instead of **Reload editor** it offers **Copy link**, to open the page in another browser (not on iPhone and iPad,
where only the system update helps); if the browser refuses the clipboard, the address is shown to copy by hand.
The driver help line stays away. On a first visit the **Choose project** window covers the preview, so it shows the
same advice with **Copy link** at its top (`src/components/common/MissingWebGpuNotice.tsx`); the window stays usable,
since projects and the timeline work without WebGPU. The status in the menu bar reads **No WebGPU**, with the advice
as its tooltip. The phone view (`/m`) shows the advice in the flow of its home screen and in the preview, not as a
card over the first home card, and without **Reload**. An export started in such a browser fails with the same
words. A browser that has the interface but no working GPU keeps *WebGPU is not working* with the setup advice.

After unexpected device loss, the context drops the lost device after cache
cleanup and makes up to three recovery attempts for settled failures. Recovery
waits for asynchronous renderer resources before making the preview ready.
Timeouts and unsupported runtimes terminate with a visible error rather than
an indefinite loading state. Destroy/reinitialize invalidates older recovery
work, and retained output canvases are rebound to the replacement device.
The 3D scene renderer is recreated by the first frame that needs it and then
requests another frame, so a paused 3D scene comes back without a seek or edit.

Only the first real loss per session is reported as an error; repeats are
warnings. A loss while the page is hidden, frozen, or unloading (Android Chrome
reports it as "Device was destroyed.") is a warning and recovery waits until the
page is visible again. A real loss within 30 seconds of the device's creation
usually means the GPU process is still restarting, so recovery waits 1, 3 and 6
seconds before its attempts instead of 0.1, 0.2 and 0.3 seconds, and logs
`GPU device lost soon after it was created`. Three real losses within a minute stop recovery and show
a driver-reset message instead of looping lose/recover. That stop is its own
incident and files one error, `GPU device lost repeatedly; recovery stopped`,
with the loss message, its occurrence and the window (and `firstLoss` when an
earlier loss of the same run was still held), since the GPU stays unavailable
afterwards.

The preview then shows *WebGPU is not working* with a **Reload editor** button. It reloads like the Update button: a running save, media copies and an export finish first, and the page reloads only once the project was written. If saving fails, the editor stays and says why.

Each loss incident files at most one error. The first real loss's error waits
for the recovery outcome: a recovered device reports `Device lost`, while a
recovery that gives up (for example when Chrome refuses a new adapter after
repeated GPU-process crashes) reports only `GPU recovery failed`, including the
loss message of that incident as `lostDevice` (also for a later loss whose
`Device lost` was not filed again). The individual recovery attempts in between
are warnings. The preview then says the GPU stopped responding and asks to save
and reload the editor to restore it. Because the GPU already worked in this
session, a recovery failure shows no setup advice: no Linux Vulkan banner and no
driver/Vulkan help line (`setEngineInitFailed(..., { setupAdvice: false })`). The console capture in runtime diagnostics
drops the Logger's clock prefix so a logged failure keeps one stable message.

### Pipelines the driver cannot build

A render or compute pipeline can fail in validation, in the driver compiler
(`internal`, e.g. `CreateGraphicsPipelines failed with VK_ERROR_UNKNOWN` on
Android Vulkan drivers) or for lack of memory. WebGPU still returns a pipeline
object; setting it, or a bind group made from its `auto` layout, invalidates the
whole command buffer, so every layer of the frame disappears.

`guardGpuDevice(device, source)` (`src/engine/core/gpuPipelineGuard.ts`) is
installed right after every `requestDevice` that renders: the editor
(`WebGPUContext`), the render worker, thumbnails, look thumbnails and the photo
guide preview. It scopes every synchronous pipeline creation for all three
error kinds and remembers failed pipelines. Once one failed, render passes,
compute passes and render bundles skip its `setPipeline`, draws, dispatches and
bind groups derived from it, so only that feature is missing. Work encoded with
a pipeline before its verdict arrives is not protected: by the WebGPU spec the
pass invalidates its encoder, so every browser loses that command buffer, and
shipping Safari also keeps the encoder locked after a pass that set the failed
pipeline, so its next `beginComputePass` fails with `encoder state is
invalid`. Features that encode right after creating pipelines wait for
`gpuPipelineSettled` first (effect pipeline cache, flock session gate, flock
renderer). Healthy devices pay nothing: passes
are only wrapped after a failure. Each failure is logged with feature, label,
kind and driver message (huge messages are condensed to their first line and
compiler error lines: WebKit prefixes the whole generated Metal source); the preview shows "Not supported by this graphics
driver" with the affected features (`PreviewGpuFailureNotice`, full messages as
tooltip). A new device clears the records of its source. Unlabeled shader modules
get a label from their entry points and a source hash, and a validation failure
starts with the first compiler errors and their source lines.

Firefox validates WGSL with naga, which rejects `ptr<storage>` and `ptr<uniform>`
function parameters.

Callers that must react themselves use `createCheckedPipeline(device, create)`,
which returns the pipeline and its verdict without opening competing error
scopes on a guarded device: effects skip and report themselves in the effect
card, and the HAP export encoder falls back to its CPU encoder. On an unguarded
device `createCheckedPipeline` also records the verdict for `gpuPipelineSettled`.
`markGpuPipelineFallback(pipeline, note)` declares that the owner switches to an
equivalent implementation when the pipeline fails: it raises no "not
supported" notice, and is reported once per page session as a non-fatal
ERROR-level log starting with `GPU pipeline fallback used` (guarded and
unguarded devices), carrying the condensed driver message. Only errors reach
the production diagnostics feed; the classifier gives it the failure code
`gpu_pipeline_fallback`, so triage can tell it from a skipped feature.

### Texture paths

**Video**

- `HTMLVideoElement` is imported as an external texture when the browser supports it.
- `VideoFrame` can also be imported as an external texture.
- Firefox preview uses copied textures instead of external video import because imported frames can intermittently go black.
- Android Chromium copies HTML-video preview frames into persistent GPU textures during playback, pause, and seeking because its external video textures can otherwise present intermittent black frames.

**Video with alpha**

WebGPU promises straight colour from an external texture, but Chrome hands out video with alpha premultiplied: RGBA 200,100,50,128 samples as 100,50,25,128. The compositor and every effect work with straight colour, so imported video with alpha would come out too dark at soft edges and half-transparent areas (colour × alpha², not colour × alpha).

Measured in Chrome (AMD RDNA 3, Vulkan), 9.12.2026:

| Source | `importExternalTexture` | `copyExternalImageToTexture` | with `premultipliedAlpha: true` |
|---|---|---|---|
| `VideoFrame` RGBA / BGRA buffer (HAP, DXV, ProRes decode) | premultiplied | straight | premultiplied |
| `VideoFrame` from a 2D or premultiplied WebGPU canvas | premultiplied | straight | premultiplied |
| `HTMLVideoElement` playing VP9 with alpha (frames are `I420A`) | premultiplied | straight | premultiplied |
| `VideoFrame` taken from that element | premultiplied | straight | premultiplied |
| `ImageBitmap` of a PNG with alpha | not importable | straight | premultiplied |

- At startup the engine measures once per device how external textures deliver alpha (`src/engine/texture/externalTextureAlpha.ts`). The result is logged (`ExternalTextureAlpha`) and shown in getStats as `externalTextureAlpha` (`mode`: `premultiplied`, `straight` or `unknown`, plus the sampled pixel).
- Where the device premultiplies, or the measurement failed, video frames with alpha (`RGBA`, `BGRA`, `I4xxA` formats; video elements whose frames are `I420A`) are copied straight with `copyExternalImageToTexture` instead of imported. Effects, masks, nested compositions and export then all see straight colour, as with images.
- Opaque video (`I420`, `NV12`, `RGBX`, a `null` format from hardware decoders) keeps its zero-copy import; an H.264 preview is bit-identical with and without the alpha check.
- The worker renderer copies alpha frames for the same reason (`workerVideoFrameNeedsStraightAlphaUpload`).
- Measured only in Chrome on AMD RDNA 3 (Vulkan, Linux). Windows (D3D), Firefox, Safari and Mesa drivers are not measured; the startup measurement decides there too, and if it fails, alpha video is copied.
- Not covered: the Slit Scan shared-source block samples imported frames directly, so an alpha source there stays premultiplied.
- The transparency grid of the preview adds the composited (premultiplied) colour over the checkerboard, so soft edges on the grid keep their brightness.

**Images and canvas**

- Images and canvases are copied into `rgba8unorm` GPU textures.
- Cached image views are reused when possible.

**Motion shapes**

- `motion-shape` clips render through `src/engine/motion/MotionRenderer.ts`.
- Rectangle, ellipse, polygon, and star primitives are drawn with analytic WGSL SDFs into transparent `rgba8unorm` textures.
- A bounded uniform layout composites up to 8 ordered color-fill, stroke, linear-gradient, radial-gradient, or texture-fill appearances, with up to 8 stable stops per gradient and six shader blend modes.
- Replicated motion shapes use a per-shape instance buffer and instanced draws in the same shader path. The shader ceiling is 100,000 instances; effective counts are also constrained by the device, render target, and configured user limit.
- The resulting texture view is composited through the normal `CompositorPipeline`, so masks, effects, blend mode, nested comps, preview targets, and export share the same downstream path.

**Masks**

- Mask textures are uploaded per layer.
- A 1x1 white fallback texture is used when no mask is present.

**Limits**

- The zero-copy path only applies when the browser and source type support it. Preview and export have explicit fallback paths.

### Render loop

- Idle mode starts after about 1 second of no activity.
- Idle detection is initially suppressed so browser video surfaces can warm up; it is lifted by the first play event or after about 3 seconds.
- Playback is limited to about 60 fps.
- Scrubbing is limited to about 60 fps unless a fresh video frame arrives, which bypasses the limiter.
- While a video plays, its decoded frames also fill the scrubbing cache. That capture keeps to about 1.5 ms of main thread per played frame on average: when `createImageBitmap` of a video converts synchronously (about 6 ms per 1080p frame on Linux/Vulkan), the following frames pass uncached, so playback keeps its frame rate. `ScrubTextureCache.getPlaybackCaptureStats()` reports the last capture cost and the frames that passed.
- A render request is consumed only by a frame that reaches the render callback. Frames skipped during device recovery, export, or while editor content publication is blocked (project open or composition switch) keep the request, so the first frame after the gate reopens shows the change. A direct `renderHostPort.render()` made while publication is blocked becomes such a request instead of being dropped.
- During playback and scrubbing the preview keeps one GPU submission in flight and coalesces newer requests until `onSubmittedWorkDone()` settles; a paused preview submits every request for a new picture at once, however many earlier paused submissions are still pending, so a seek onto a new clip is shown immediately even when WebKit settles earlier fences late. A paused request waits and coalesces only when the same picture (composition, timeline time and layer/clip identities) is already in flight, which keeps slider drags bounded; a safety bound of 6 distinct paused targets in flight defers further frames and logs `Preview GPU queue saturated`. `getPreviewGpuBackpressureState(device)` reports in-flight submissions, a pending request and the stalled-fence count. A completion fence that does not settle within 1 second releases the queue, renders the newest request, and logs `Preview GPU completion did not settle` with a running count, so a stalled fence cannot freeze the preview until a reload. Until a device completed its first preview fence (pipeline and shader compilation at cold start), the window is 5 seconds and a release is logged at info, so the warning always means a stall of a warmed-up device.
- Paused and scrub-settle holds re-present the previous composite only while the current layers show the same clips and sources; a frame whose raster or nested composition is not ready yet on another clip renders empty instead of keeping the previous clip's picture, and canvas/image rasters that were not collected request follow-up frames.

**Watchdog**

- A watchdog checks for stalls every 2 seconds.
- If the render loop stops producing frames for about 3 seconds while it should be active, it wakes the loop or restarts it.
- Stall time is measured only while frames are wanted and possible: idle periods, a hidden tab, export, device recovery and a held publication (project switch, editing handed to another tab) advance the baseline instead of counting as a stall.
- When the browser delivers no animation frames although the page reports visible (background or occluded window), the check is paused; a one-shot probe frame tells this apart from a loop that lost its callback, which is restarted with a warning.

**Export and RAM preview**

- The render loop skips preview rendering while export is active.
- Export and RAM preview both set flags through `ExportCanvasManager`.
- These modes are separate from the normal preview path, but they share the same engine.

### Preview fallback chain

`RenderDispatcher` uses a best-effort chain for video preview:

1. Cached scrubbing frame
2. Copied fallback frame
3. Live external texture import
4. Last known frame or same-clip hold frame

This is why preview can stay stable during seeks while a fresh frame is pending.

**Firefox and external textures**

- Firefox uses `getCopiedHtmlVideoPreviewFrame()` for HTML video preview stability.
- That path copies the current video frame into a persistent GPU texture and falls back to the previous stable frame when needed.
- Firefox 157 exposes WebGPU without `importExternalTexture`/`texture_external`. `supportsExternalTextures(device)` (`src/engine/texture/externalTextureSupport.ts`) detects this and logs one warning. The compositor then creates no external composite/copy pipelines (`resources.external` is `null`), `TextureManager.importVideoTexture()` returns `null` so collectors use copied textures, and `TemporalFrameUploader` copies decoded `VideoFrame`s into its transfer texture; Slit Scan skips the external-texture shared-source block and uses the atlas path. Without the check, startup raises uncaptured shader, bind-group-layout and pipeline validation errors.
- On Chromium, an import that fails because the video frame has no GPU backing yet ("doesn't have back resource", seen with a just-started live camera) is logged as a warning and retried next frame; other import failures stay errors.

### Output and export

**OutputPipeline**

- The output pipeline uses separate uniform buffers for transparency grid off/on and stacked-alpha export.
- Full-frame output and compositor passes draw one oversized triangle, avoiding a diagonal seam or missing half-frame when a mobile WebGPU driver drops one primitive from a two-triangle quad.
- `renderToCanvas()` catches canvas-context loss and simply skips that target for the frame.
- Bind-group caches are separate per output mode.

**Stacked alpha**

- Stacked alpha doubles the encoded export height.
- RGB is rendered in the top half and alpha grayscale in the bottom half.
- `ExportCanvasManager` creates the doubled-height OffscreenCanvas when stacked alpha is enabled.

**Readback**

- `readPixels()` is the CPU fallback path.
- It is used by export fallback paths and preview capture utilities.
- It is slower than the zero-copy export path and should be treated as a fallback, not the normal route.

**Export canvas**

`ExportCanvasManager` is responsible for export-state flags and the export canvas lifecycle.

- `initExportCanvas()` creates an OffscreenCanvas with WebGPU context.
- `createVideoFrameFromExport()` constructs the `VideoFrame` right after the render, without waiting for the queue; WebCodecs owns the GPU synchronization. After one failed capture the rest of the export uses the fallback.
- If the zero-copy path cannot be created, export falls back to `readPixels()`.
- `cleanupExportCanvas()` clears the canvas and stacked-alpha state after export.

Limit:

- Zero-copy export only works when OffscreenCanvas + WebGPU + `VideoFrame` creation are available and the export canvas can be configured.

### Caches and preview quality

- `ScrubbingCache` keeps up to 192 video scrub frames at 30 fps quantization, with a 192 MiB texture budget and a 960-pixel maximum source dimension.
- Composite RAM preview caches are capped at 900 frames and 512 MiB.
- GPU RAM preview cache is capped at 60 frames.
- These are hard cache limits from code.

**Preview quality**

- `useEngine()` scales the active-composition base resolution by the persisted preview-quality multiplier before calling `engine.setResolution(...)`.
- `Full`, `Half`, and `Quarter` therefore change the GPU render size for engine-backed preview targets.
- Export output resolution comes from the composition/export settings, not from preview quality.

### Feature flags

Runtime flags are exposed on `window.__ENGINE_FLAGS__` (`src/engine/featureFlags.ts`).

- `useFullWebCodecsPlayback` and `disableHtmlPreviewFallback` are synced with the persisted settings toggle.
- `useLiveSlotTrigger` swaps slot-grid clicks from editor-open behavior to direct live triggering.
- `useWarmSlotDecks` prepares reusable slot-owned live decks for faster layer adoption.
- `use3DLayers` is on. `useGaussianSplat` is set to `true` but no code reads it; splat layers do not depend on it.
- `workerFirstRenderHost` exists for worker-host presentation, but defaults to `false`; the main-thread render host remains the default.
- `timelineCanvasWorker` is enabled for eligible timeline rows; it is separate from the main preview render host.
- `turboResProRes`, `dxvGpuDecode` and `mxfBrowserDecode` choose decoders ([ProRes](./ProRes-Browser-Decode.md), [DXV](./DXV.md), [MXF](./MXF-Browser-Decode.md)).
- Motion shape/appearance rendering and the Grid Replicator MVP are always part of the native layer path.

## Key files

| File | Role |
|---|---|
| `src/engine/WebGPUEngine.ts` | facade |
| `src/engine/core/WebGPUContext.ts`, `gpuDeviceRequest.ts` | adapter and device, recovery |
| `src/engine/core/gpuPipelineGuard.ts` | failed pipelines |
| `src/engine/core/gpuUniformRing.ts` | per-draw buffers |
| `src/engine/core/gpuDeviceOwners.ts` | GPU objects outside the engine |
| `src/engine/core/RenderTargetManager.ts` | ping/pong and preview buffers |
| `src/engine/render/RenderLoop.ts`, `RenderDispatcher.ts` | frame loop, per-frame work |
| `src/engine/render/htmlVideoPreviewFallback.ts` | copied HTML video frames |
| `src/engine/engineCore/previewGpuBackpressure.ts` | in-flight submissions |
| `src/engine/texture/` | upload guard, frame hold, alpha check, external-texture support, scrubbing caches |
| `src/engine/pipeline/OutputPipeline.ts`, `SlicePipeline.ts` | output and slices |
| `src/engine/managers/ExportCanvasManager.ts` | export canvas, stacked alpha |
| `src/engine/motion/MotionRenderer.ts`, `shaders/motionShapes.wgsl` | motion shapes |
| `src/engine/analysis/ScopeRenderer.ts` | scopes |
| `src/engine/native3d/NativeSceneRenderer.ts` | native 3D |
| `src/engine/video/VideoFrameManager.ts` | video frames |
| `src/engine/featureFlags.ts` | runtime flags |
| `src/services/render/renderHostPort.ts`, `editorInputActivity.ts` | render requests, input-first paint |
| `src/utils/missingWebGpu.ts`, `src/components/common/MissingWebGpuNotice.tsx` | no-WebGPU advice |

## Contracts and invariants

### GPU objects, device requests and uploads

GPU objects that live outside the engine resources (module-level renderers and
caches) register with `registerGpuDeviceOwner` (`src/engine/core/gpuDeviceOwners.ts`)
and are released on every device change.

The device request asks for the adapter's full texture, buffer and storage limits.
When the browser refuses one of them, or an optional feature, by name, only that
requirement is reduced; the others stay.

Every request after the first one uses a fresh adapter with the same options
(`requestEditorDevice`, `src/engine/core/gpuDeviceRequest.ts`). Chromium consumes an
adapter with its first `requestDevice`, also a refused one, and an adapter whose
advertised features or limits the browser then refuses is stale: on Windows Chrome
every device taken from such an adapter was lost a few seconds later. The
requirements come from what the fresh adapter offers, minus what the browser
refused before. Each fresh adapter leaves the warning `Requested a fresh GPU adapter
for the next device request` and a `requestAdapter (fresh, for a device retry)`
attempt in the startup diagnostics.

Browser pixels (video, `VideoFrame`, bitmap, canvas, image) pass through
`src/engine/texture/gpuUploadGuard.ts`, installed by `guardGpuDevice`. A source
larger than `maxTextureDimension2D` never reaches the native import: size its
texture with `fitTextureSize` and the copy scales it, while layout keeps the
original size. The preview names the reduced size. Collectors take decoded frames
through `videoFrameLayerSource`, which copies a frame upright when the device
cannot import it.

The same guard keeps every `VideoFrame` that goes into the GPU alive until the queue
has finished reading it (`src/engine/texture/videoFrameGpuHold.ts`), so its owner may
close it right after the submit. Closing returns the surface to the hardware decoder,
and Chrome on Windows does not make the decoder wait for queued WebGPU work: HEVC
exports there contained a later picture or a mix of two.

### Per-draw GPU buffers (shared uniform ring)

`queue.writeBuffer()` is staged before the command buffer it belongs to is
submitted. A single buffer rewritten between draws or dispatches recorded into
one encoder therefore gives every recorded pass the last written data (two
layers of one effect both render with the second layer's settings). Destroying
or replacing a buffer that the unsubmitted encoder still references makes the
whole submit fail.

New GPU nodes and renderers must take per-draw uniforms, settings, and
vertices from `src/engine/core/gpuUniformRing.ts` instead of owning one shared
buffer:

- `GpuUniformRing.write(data)` returns a buffer that no other call in the same
  frame receives. The pool grows when a frame needs more slots and rewinds at
  the next frame start.
- `GpuFrameBuffers.ensure(key, bytes)` keeps one growable buffer per key (for
  example per output target). A replaced buffer is retired and destroyed at the
  next frame start, never mid-frame. Use `retire()` for any other buffer that a
  recorded pass may still use.
- Frames are `'explicit'` when the owner has a begin hook that runs after all
  of its encoders were submitted (`GaussianSplatGpuRenderer.beginFrame()` drives
  the splat cull, sort, particle, and effector passes). Use `'task'` for nodes
  reached from several frame owners without a shared hook (pixel-particle
  renderer, slice vertex buffers): the frame ends with the current synchronous
  section, so record and submit an encoder without an `await` in between.
- Data that a later frame reads again needs its own key, never a shared scratch
  buffer. The splat GPU sort writes into one sorted-index buffer per draw
  stream (uploaded scene plus graph branch). With a sort frequency above 1,
  skipped frames redraw that stream's own last order and count, bound to the
  current data buffer, never another layer's order or a buffer destroyed
  after growth. A
  stream's buffer is retired when its scene is released or after 600 renderer
  frames without a draw. Sort frequency 0 draws the current cull/identity
  order, never a frozen one. Cull counts are tracked per stream too.
- The splat camera uniforms, splat mesh uniforms, and splat graph compute
  slots use their own per-call pools rewound in
  `GaussianSplatGpuRenderer.beginFrame()`. They follow the same rule (one slot
  per call, nothing destroyed before the frame start) without the shared helper.

Runtimes with per-instance GPU state (Analog Signal Lab, compute image graphs)
key instances by render scope plus effect id. Nested compositions keep their
original effect ids, so the scope keeps two visible occurrences apart.

## Tests

Under `tests/unit/`:

- Startup and recovery: `webgpuContext.test.ts`, `contextRecoveryWiring.test.ts`, `outputCanvasRecovery.test.ts`, `missingWebGpu.test.ts`, `previewWebGPUFailure.test.tsx`, `editorProjectSelectionOverlay.test.tsx`.
- Device owners: `gpuDeviceOwners.test.ts` scans the source for module-level GPU state that does not register with `registerGpuDeviceOwner`.
- Pipelines and shaders: `gpuPipelineGuard.test.ts`; `scopeShaderPortability.test.ts` keeps WGSL free of pointer parameters naga rejects.
- Uploads and alpha: `gpuUploadGuard.test.ts`, `videoFrameGpuHold.test.ts`, `externalTextureAlpha.test.ts`.
- Per-draw buffers: `gpuUniformRing.test.ts`, `gpuFrameScopedRenderers.test.ts` (including two GPU-sorted splat layers across a skipped-sort frame), `splatSortPass.test.ts`, `effectsPipelineComputeInstanceScope.test.ts`.
- Render loop: `renderLoop.test.ts`, `renderLoopDeferredRequests.test.ts`, `renderLoopHeavyDefer.test.ts`, `renderLoopContentEpoch.test.ts`, `previewGpuBackpressure.test.ts`.

## Debugging

| Problem | What to check |
|---|---|
| Black preview after reload | Video GPU surfaces may not be warm yet. The engine suppresses idle until first play, but browser readiness still matters. |
| Firefox preview instability | HTML video fallback should be using copied textures, not external import. |
| Export canvas missing | Verify WebGPU context creation on OffscreenCanvas and device validity. |
| Preview stuck on an old frame until reload | Look for `Preview GPU completion did not settle` (stalled GPU fence; the queue reopens after 1 second) and `RenderLoop` debug lines about deferred requests. |
| Device lost | The engine attempts recovery and reconfigures canvases, but a manual reload may still be needed. |

- `getStats.externalTextureAlpha` shows how this device delivers alpha from external textures.
- `getPreviewGpuBackpressureState(device)` reports in-flight submissions, a pending request and stalled fences.
- `ScrubTextureCache.getPlaybackCaptureStats()` reports the playback capture cost.
- Logger modules: `RenderLoop`, `PreviewGpuBackpressure` (stalled fences, saturated queue), `WebGPUContext` (device loss and recovery), `GpuPipelineGuard` (failed pipelines with feature, label, kind and driver message), `ExternalTextureAlpha`.
