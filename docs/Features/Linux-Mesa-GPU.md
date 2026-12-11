# Linux / Mesa GPU

For developers and agents. User docs: [Preview](./Preview.md).

**Read this before adding or refactoring a `<canvas>`, `OffscreenCanvas`, or
WebGPU presentation path.** Linux fallback policy is shared across timeline
canvases, worker presentation, capture transforms, composition feedback, and
proxy scene-cut analysis. This remains a common source of "works on Windows,
blank on Linux" regressions.

## Architecture

### Why this keeps happening

MasterSelects is developed and smoke-tested primarily on Windows. On Linux,
the code treats the open-source Mesa stack and hybrid-GPU configurations as
requiring conservative canvas and WebGPU fallbacks. The shared platform gate
identifies Linux (excluding Android) from browser platform data.

Timeline chrome uses a viewport-bounded 2D canvas with worker rendering where
eligible; preview and output rendering use WebGPU. New canvas and GPU paths
must be designed against the constraints below and must use the shared fallback
policy where applicable.

These failures can be silent: successful draw calls or populated canvas
diagnostics do not prove that pixels were composited on screen. Do not rely
only on try/catch or return values when diagnosing them.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-labelledby="linux-gate-title">
<title id="linux-gate-title">The shared gate prefersSoftwareTimelineCanvas decides per platform: on desktop Linux timeline canvases render on the main thread with a software 2D context, previews and scopes render on WebGPU and present through a readback into a 2D canvas, node thumbnails and export frames leave the GPU by buffer readback; other platforms keep worker canvases and native GPU presentation.</title>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="10" y="50" width="200" height="50" rx="6" />
<text x="110" y="72" text-anchor="middle">platform gate</text>
<text x="110" y="89" text-anchor="middle">canvasPlatform.ts</text>
<rect class="docs-diagram-lane" x="300" y="8" width="450" height="30" rx="4" />
<text x="525" y="28" text-anchor="middle">timeline: main-thread 2D, viewport-sized, ≤ 8192 px</text>
<rect class="docs-diagram-lane" x="300" y="44" width="450" height="30" rx="4" />
<text x="525" y="64" text-anchor="middle">preview, outputs, scopes: WebGPU render, software present</text>
<rect class="docs-diagram-lane" x="300" y="80" width="450" height="30" rx="4" />
<text x="525" y="100" text-anchor="middle">node thumbnails, export: buffer readback</text>
<rect class="docs-diagram-lane docs-diagram-muted" x="300" y="116" width="450" height="30" rx="4" />
<text x="525" y="136" text-anchor="middle">other platforms: worker canvases, native GPU presentation</text>
<path d="M210 70 L296 23" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 74 L296 59" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 78 L296 95" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 82 L296 131" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>Rendering stays on WebGPU everywhere; on Linux only the way pixels reach the screen or the CPU changes.</figcaption>
</figure>

### Software presentation of GPU preview on Linux

Linux desktop uses a main-thread 2D canvas for preview and registered output
surfaces. The complete image is still rendered on WebGPU, including strands,
path tracing, transparency grids, and output slices. A single asynchronous GPU
readback presents the newest completed image as software pixels, with bounded
canvas dimensions. This avoids transparent/blank GPU canvases that expose stale
window contents on Mesa. Android and other desktop platforms retain native GPU
presentation. It adds a final readback cost on Linux; rendering and export quality
are unchanged. WebGPU must still be available to perform the rendering.

How a frame gets on screen (`src/engine/core/SoftwareOutputCanvas.ts`):

- **Readback right after the render.** `getCurrentTexture()` queues the copy in
  a microtask, so it is submitted right behind the caller's render. Up to two
  readbacks run at once (the next frame's copy does not wait for the previous
  mapping); a third frame waits and only the newest frame is kept. Readback
  buffers come from a small pool instead of being created per frame.
- **Colour swap on the GPU.** A tiny pass (`softwarePresentRgba.ts`) converts the
  BGRA output to RGBA before the copy. `putImageData` then paints an `ImageData`
  built over the mapped buffer itself, including the 256-byte row padding, cut
  off by the dirty rectangle: no JavaScript pixel copy and no 8 MB array per
  1080p frame. Until the pipeline is ready (it is created asynchronously), or if
  the device refuses it, `softwareCanvasPixels` (in `SoftwareOutputCanvas.ts`) swaps on the CPU.
- **Painting on the animation frame, main preview first**
  (`softwarePresentScheduler.ts`). Finished readbacks are painted in one
  `requestAnimationFrame` callback. Main previews paint first; secondary
  surfaces (independent preview panels, scopes) paint only while the frame has
  used less than 4 ms, and at the latest 100 ms after they became ready. A
  second panel cannot delay the main preview's present.
- **Backing at the shown size** (`src/components/preview/previewCanvasBacking.ts`).
  The canvas backing follows the size the preview is shown at (CSS size times
  view zoom times device pixel ratio, the ratio capped at 2), in steps of an
  eighth of the render size, never above it. A 4K panel 478 px wide reads back
  480x270 instead of 3840x2160. Native presentation keeps the render size.

Measured headless (AMD RDNA 3 iGPU, ANGLE Vulkan, stage scene with two GLB
models; main preview 478 px wide, a second preview on a 4K composition; 3 s W
drive, three runs), compared with the path without these measures: main-preview presents
59.7-60/s (52-54/s without); gap p90 17.5-18 ms (25-28 ms); p99 22-23 ms
(41-56 ms); gaps over 25 ms 0-1 (14-18). With the backing forced to 1080p (the
readback pipeline alone) the main preview still holds 59-60/s with p90 17-18 ms.

#### Native presentation as an opt-in

`localStorage['ms.preview.nativeLinuxPresent'] = '1'`, or the switch **Native GPU preview
presentation (Linux, experimental)** under **Performance > GPU**, switches preview and output canvases back to a `webgpu` canvas context on Linux
(`isNativeLinuxPreviewPresentActive` in `src/utils/canvasPlatform.ts`). The switch
lives in `PerformanceSettings.tsx`, which only the phone settings sheet mounts
(`PhoneSettingsPages.tsx`); the desktop **Edit → Settings...** dialog has no Performance
page, so on a desktop the localStorage key is the way in. It takes
effect after a page reload: a canvas that once returned a 2D context can never
return a `webgpu` one, so the choice is read once per page. Software presentation
stays the default because native canvases on Mesa may never be composited
(transparent or blank preview, stale window contents) even though every draw
call succeeds. If the preview stays blank with the opt-in, switch it off and
reload. Timeline canvases are not affected.

### Node card previews

Thumbnails on node cards are captured during the normal WebGPU render: each requested
stage draws a small tile (at most 256 px) into one 1024x512 atlas. Only the way out of the
GPU differs by platform:

- **Linux desktop:** the atlas is a plain texture. `copyTextureToBuffer` and `mapAsync` read
  the used rows (at most 2 MiB per batch of eight tiles), and each tile becomes an
  `ImageBitmap` made from software pixels. No GPU canvas takes part.
- **Other platforms:** the atlas is a WebGPU `OffscreenCanvas` and leaves through
  `transferToImageBitmap()`. Mesa can return a blank bitmap from that call without an error,
  the same class of failure as in export capture below.

Transparent pixels look the same on both paths. The capture keeps its usual limits: 3 Hz per
card in the software node canvas, and one shared budget during playback. If the capture
cannot start, render or read back, the card names that step and the log module
`NodePreviewTextureTap` has the error.

### Video export capture

On desktop Linux, export uses compositor texture readback instead of constructing
VideoFrames from a WebGPU OffscreenCanvas: that conversion can succeed while
returning black frames. The shared platform policy selects the fallback before
export starts. Rendering still runs on WebGPU; capture incurs a GPU-to-CPU copy.
Stacked-alpha readback places RGB above alpha-as-luma, matching the output shader.
Android and other platforms retain the GPU canvas capture path.

### Linux WebGPU warning

The Vulkan troubleshooting banner appears only after WebGPU initialization
fails on desktop Linux, including the worker render host. It is not shown when
recovery after a device loss fails, because WebGPU already worked in that
session. Successful initialization clears the banner. Android and non-Chromium
browsers are excluded (Firefox on Linux has no WebGPU and no `chrome://flags`; its
error panel says to use a current Chrome, Edge or Safari), and dismissing the
banner remains persistent. The message suggests checking hardware acceleration,
drivers, and Chrome's Vulkan setting; it does not claim Vulkan is disabled.
Websites cannot read Chrome's Vulkan flag, so working WebGPU is the condition
used to hide this warning.

## Key files

| Files | Role |
|---|---|
| `src/utils/canvasPlatform.ts` | the shared `prefersSoftwareTimelineCanvas()` Linux gate and the native-presentation opt-in |
| `src/components/timeline/utils/timelineCanvasPlatform.ts` | re-exports the gate for timeline callers |
| `src/engine/core/SoftwareOutputCanvas.ts`, `softwarePresentRgba.ts`, `softwarePresentScheduler.ts` | software presentation |
| `src/components/preview/previewCanvasBacking.ts` | backing at the shown size |
| `src/components/timeline/hooks/useTimelineClipCanvasViewport.ts` | viewport-window sizing and the 8192-device-pixel backing-store cap (rules 1–2) |
| `src/components/timeline/hooks/useTimelineClipCanvasWorkerRuntime.ts` | worker disabled on Linux (rule 3) |
| `src/components/timeline/utils/timelineClipCanvasMainThreadSurface.ts` | `willReadFrequently` software raster on Linux (rule 4) |
| `src/engine/core/WebGPUContext.ts` | same-GPU recovery |
| `src/engine/core/gpuDeviceRequest.ts` | request timeouts (mode 5) |
| `src/engine/texture/gpuUploadGuard.ts` | copy path after a failed shared-image import (modes 4 and 6) |
| `src/services/render/renderHostPort.ts` | consumer of the Linux canvas policy |
| `src/services/capture/recording/frameTransform.ts` | consumer of the Linux canvas policy |
| `src/services/mediaRuntime/liveInputRuntime.ts` | consumer of the Linux canvas policy |
| `src/services/sceneCutDetection/proxySceneCutAnalyzer.ts` | consumer of the Linux canvas policy |
| `src/components/panels/scopes/useScopeAnalysis.ts` | scopes: WebGPU render, `SoftwareOutputCanvas` present, one context per canvas |
| `src/services/nodePreview/previewAtlasSurfaces.ts` | node card thumbnails leave the GPU by buffer readback on Linux (see [Node card previews](#node-card-previews)) |

## Contracts and invariants

### Known Mesa failure modes

| # | Symptom | Mechanism | Mitigation in code |
|---|---|---|---|
| 1 | A `<canvas>` goes **blank** past a certain size / when zoomed | An oversized canvas backing store can fail to composite on Linux. The timeline guard does not use the WebGPU texture limit as its canvas limit. | Size canvases to the **visible viewport + overscan**, never the full content width. The timeline backing store is capped at 8192 device pixels. See `useTimelineClipCanvasViewport.ts`. |
| 2 | A worker-driven `OffscreenCanvas` shows for **short** lanes but not **taller** ones | `transferControlToOffscreen()` + a worker 2D context fails to composite the placeholder element for larger surfaces. | Prefer the main-thread renderer on Linux. See `useTimelineClipCanvasWorkerRuntime.ts`. |
| 3 | Canvas content **disappears on minimize/restore**, returning only on hover/interaction | GPU-backed canvas composition can be unreliable after visibility changes. | The Linux main-thread timeline path requests a 2D context with `willReadFrequently: true`; it is also used as the fallback after worker failure. See `timelineClipCanvasMainThreadSurface.ts`. |
| 4 | Video preview is **black**, render loop stalls, then device lost | `device.importExternalTexture({ source })` can return an invalid-but-not-null external texture on open-source Mesa drivers (issue #46). | WebGPU video path; separate from the canvas issues above. An import that reports the mode 6 error switches to copying (see mode 6). |
| 5 | `requestAdapter/requestDevice timed out after Nms` | The browser did not answer the GPU request in time. The timer is cleared as soon as the request settles, so the message is a real failure. | The preview shows the timeout; see [Initialization Failures](./GPU-Engine.md#initialization-failures-and-device-recovery). |
| 6 | Video preview is **black during playback** on a hybrid-GPU system (for example NVIDIA + AMD iGPU), while other media still shows | Chrome decodes and composites video on its default GPU. A WebGPU device on the other GPU cannot import those frames: Dawn/Vulkan reports `Requested allocation size ... is smaller than the image requires` and every external texture and video copy turns invalid. | The engine never moves to the other GPU on its own: no low-power switch after a device loss or a failed adapter request (it falls back to the browser default adapter instead). The settings migration to version 4 resets the GPU power preference to High Performance once. The same error also occurs without a GPU switch. After the first one, `gpuUploadGuard.ts` copies all browser pixels through a software canvas and `writeTexture`, for the whole tab session including device recovery and reloads, and the preview says so. |

### Rules for canvas / GPU code

1. **Size to the viewport, not the content.** A timeline/scrolling canvas must
   span the visible viewport plus a small overscan and slide with the scroll
   offset. Never allocate a canvas as wide (or tall) as the full content; at
   high zoom it will exceed the compositable size and blank on Mesa.
2. **Cap the backing store.** Clamp `width * devicePixelRatio` and
   `height * devicePixelRatio` to a safe maximum (we use `8192`), independent of
   `MAX_TEXTURE_SIZE`.
3. **Be cautious with worker `OffscreenCanvas`.** It is an optimization, not a
   baseline. Gate it off where compositing is unreliable (Linux) and keep a
   first-class main-thread fallback that is exercised, not just theoretical.
4. **Prefer the shared Linux software fallback** for long-lived 2D canvases
   (`willReadFrequently: true`) where a canvas is used for pixel processing or
   presentation.
5. **Route canvas fallback decisions through one helper.** Use
   `prefersSoftwareTimelineCanvas()` from `src/utils/canvasPlatform.ts` (the
   timeline utility is a compatibility re-export).
6. **Never trust silent success.** Draw calls completing, diagnostics reporting
   N clips drawn, or `getImageData` showing pixels do **not** prove the canvas
   is on screen. Compositing is a separate step the page cannot observe.
7. **Keep the main-thread path at parity with the worker path.** Because the
   timeline worker is gated off on Linux, the main-thread renderer is the only
   timeline clip-canvas path Linux users see. Fold the same live interaction
   geometry (drag/trim start/duration/in/out) into both paths; the current
   main-thread MIDI preview explicitly builds from geometry-adjusted clips.

## Tests

Under `tests/unit/`: `canvasPlatform.test.ts`, `softwareOutputCanvas.test.ts`, `previewCanvasBacking.test.ts`, `gpuUploadGuard.test.ts`, `linuxVulkanWarning.test.tsx`, `nodePreviewTextureTap.test.ts`, and the timeline clip-canvas tests (`TimelineClipCanvasWorkerRuntime.test.tsx`, `timelineClipCanvasMainThreadDraw.test.ts`, `timelineClipCanvasBackendContinuity.test.tsx`, `timelineClipCanvasClipGeometry.test.ts`, `timelineClipCanvasWorkerModel.test.ts`). They check the decisions and the pixel paths; only a real Linux desktop shows whether pixels are composited.

## Debugging

### How to diagnose (no console access required)

Use the AI debug bridge (see [Agent debug tools](./Debugging-Agent-Tools.md)):

- `getStats` → `timelineCanvas` diagnostics report per-track `workerMode`,
  `drawnClipCount`, and `workerError`. "All drawn, no errors, nothing visible"
  is the signature of a compositing/size failure.
- Temporary `Logger.warn(...)` probes read back through `getLogs` can report a
  canvas's backing dimensions, `getImageData` opaque-pixel counts, and computed
  visibility — enough to separate a size/compositing failure from a CSS
  regression or a genuine empty backing, without the user touching DevTools.
