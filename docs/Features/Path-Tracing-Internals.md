[Back to Path Tracing](./Path-Tracing.md)

# Path tracing internals

For developers and agents. User docs: [Path Tracing](./Path-Tracing.md). Export side: [Export internals: render quality](./Export-Internals.md#render-quality).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 780 190" role="img" aria-labelledby="pt-arch-title">
<title id="pt-arch-title">The shared scene is emitted into fibers, voxels and objects, packed into a BVH, traced by the integrator; the realtime path adds ReSTIR, a radiance cache, SVGF and an upscaler, the still and export path accumulates samples and runs OIDN; both resolve into the scene target</title>
<defs><marker id="pt-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="65" width="120" height="56" rx="6"/><text x="70" y="89" text-anchor="middle">shared scene</text><text x="70" y="109" text-anchor="middle" class="docs-diagram-muted">layers</text>
<rect class="docs-diagram-clip" x="160" y="65" width="120" height="56" rx="6"/><text x="220" y="89" text-anchor="middle">scene/</text><text x="220" y="109" text-anchor="middle" class="docs-diagram-muted">emission</text>
<rect class="docs-diagram-clip" x="310" y="65" width="110" height="56" rx="6"/><text x="365" y="89" text-anchor="middle">bvh/</text><text x="365" y="109" text-anchor="middle" class="docs-diagram-muted">LBVH + TLAS</text>
<rect class="docs-diagram-clip--alt" x="460" y="15" width="170" height="56" rx="6"/><text x="545" y="39" text-anchor="middle">realtime</text><text x="545" y="59" text-anchor="middle" class="docs-diagram-muted">ReSTIR · cache · SVGF</text>
<rect class="docs-diagram-clip--alt" x="460" y="115" width="170" height="56" rx="6"/><text x="545" y="139" text-anchor="middle">still / export</text><text x="545" y="159" text-anchor="middle" class="docs-diagram-muted">accumulate · OIDN</text>
<rect class="docs-diagram-clip" x="660" y="65" width="110" height="56" rx="6"/><text x="715" y="89" text-anchor="middle">resolve</text><text x="715" y="109" text-anchor="middle" class="docs-diagram-muted">scene target</text>
<g stroke="currentColor" stroke-width="1.5" fill="none" marker-end="url(#pt-arch-arrow)">
<path d="M130 93 L156 93"/><path d="M280 93 L306 93"/><path d="M420 85 L456 50"/><path d="M420 101 L456 136"/><path d="M630 43 L668 80"/><path d="M630 143 L668 108"/>
</g>
</svg>
<figcaption>One scene build feeds two integrator paths; the composition's engine and the runtime mode pick one.</figcaption>
</figure>

The renderer uses WebGPU compute shaders with a custom BVH traversal; the shipped renderer has no CUDA, OptiX or hardware ray-tracing backend (a dev-only native OptiX helper is described under Debugging). Every fibre of a Weave yarn is a round-cone segment the rays hit, shaded with a hair BSDF. Meshes, primitives, planes, voxel reliefs and Flock points are traced too; FaceCables, Flock lines, instances and glyphs and Gaussian splats stay rasterized over the traced image with the traced primary depth. HDR colour and tone mapping are shared with the raster.

`PathTraceRuntime` has three modes:

- **Realtime** (camera, scene or timeline moving): one sample per pixel with ReSTIR direct light, indirect light that ends in a SHaRC radiance cache from its second bounce, a fibre-aware SVGF denoiser and a temporal upscaler to the output size. Internal resolution drops below the selected render scale when the measured cost exceeds the 12 ms preview budget.
- **Still** (everything holds still): unbiased samples accumulate at the selected render scale in centre-first tiles (or from the centre of a render region). OIDN runs at 16 samples and at the target.
- **Export**: each frame renders to its sample target, or until every pixel is below the adaptive threshold (after 16 samples), or until the time limit; then OIDN ("standard" model) when denoise is on.

The runtime runs wherever the 3D scene renders: on the main thread (default) or inside the GPU worker (`worker-gpu-only`). In the worker each presented frame reports the status and whether it wants another frame (still converging, a finished denoise); the main thread schedules it, so the toolbar chip behaves the same in both hosts. Export of a `worker-gpu-only` session renders on the main thread.

## Key files

All under `src/engine/native3d/pathtrace/`:

| Folder | Content |
|---|---|
| `contracts/` | Record layouts (TS and WGSL mirror), bind group layouts, fixed WGSL interfaces (`pt_trace_closest`, `pt_trace_transmittance`, `pt_bsdf_*`, `pt_sample_light`, `pt_cache_*`) |
| `bvh/` | GPU LBVH (Morton codes, radix sort, Karras hierarchy, bottom-up bounds, refit with SAH-based rebuild), two-child traversal nodes, two-level traversal with any-hit shadow rays |
| `scene/` | Fibre emission from the shared strand geometry, voxel emission, object pool, materials, texture atlas, paged buffers, TLAS |
| `materials/` | Chiang 2016 hair BSDF with matte, coat and fuzz; GGX with VNDF sampling for surfaces |
| `lights/` | Sphere, rect, environment (HDRI, alias table) and distant lights, power-weighted selection, MIS |
| `integrator/` | Reference megakernel (still, export), realtime integrator, resolve into the scene target |
| `restir/`, `cache/` | ReSTIR DI reservoirs and reuse; SHaRC hash-grid cache |
| `denoise/` | OIDN (oidn-web, MIT; weights Apache-2.0 in `public/oidn/`), SVGF, temporal upscaler |
| `runtime/` | `PathTraceRuntime`, realtime renderer, dispatch budget, preview scheduler, pass profiler, status |
| `native/` | Bridge to the optional native OptiX helper |

Settings: `src/types/renderSettings.ts` (composition render settings, camera lens, export render quality). UI: `src/components/preview/PreviewRenderEngineControls.tsx`, `PreviewPathTraceStatus.tsx`, `PathTraceRegionOverlay.tsx`, `src/components/panels/properties/transformTab/CameraLensSection.tsx`, `src/components/export/panel/ExportRenderQualitySection.tsx`.

## Contracts and invariants

- **No dispatch may run long.** Partial still previews run in small tiles, whole-image batches in horizontal bands, one compute pass each, sized from measured GPU time (timestamp queries) to about 6 ms. Planning never assumes less than 100 ns per pixel sample and never puts more than 2¹⁸ pixel samples into one dispatch: a long dispatch makes Windows reset the GPU, and Chrome then blocks WebGPU until restarted.
- **No preview backlog.** At most one scene submission is in flight per runtime. After GPU completion the preview leaves an idle gap of a quarter of the submission's elapsed time while the view is still and half while it moves (at least 4 ms) and reuses the presented image meanwhile. Still samples count as complete only once every pixel was sampled; the status shows fractional progress through the next sample. The realtime history warms during accumulation only when both fit the budget. These are measured scheduling budgets, not a guarantee for every shader on every GPU.
- **Export is independent of preview throttling.** It keeps fixed full-image batches of 4 samples with a frame-independent scramble seed, so the same frame renders bit-identically unless it hits the time limit. An open shutter splits the frame into up to 8 time slices (halved until the count divides the sample count); the exporter builds the layers at each slice time and refits the scene per slice. Raster export renders N jittered sub-samples per frame. The render region is ignored in export.
- **No NaN or infinite value leaves a pass.** Path samples, ReSTIR weights, SVGF histories, the upscaler and the OIDN input drop them. Rays with NaN or infinite components are rejected before traversal, and every trace stops after 1024 node visits.
- **Limits fall back visibly.** A scene beyond the device limits (two storage buffers of segments or nodes, `PT_MAX_MATERIALS` = 512) returns the `fallback` state with a reason; the preview renders raster and the chip shows **Raster fallback**.
- **Caching.** Unchanged planes reuse their acceleration structure, so they do not restart a still image. Switching to Raster cancels preview wakeups and pending denoising; a batch already submitted still finishes.
- **Fibre LOD.** While the view moves, fibres thin out with a hashed share per yarn; still images and export use all fibres.
- **Planes** emit their texture (unlit, like the raster); a `material.surface` roughness or metallic makes a plane a lit surface.
- **Tone mapping.** `auto` resolves to `standard` for raster and `agx` for path traced; Standard at 0 EV equals the plain raster look. A disabled Physical Camera renders with Standard at 0 EV and keeps its stored values.
- **Defaults.** Composition: raster, scale 0.5, 256 still samples, 8 bounces, indirect clamp 10. Export: engine raster, 1 sub-sample, 256 spp, adaptive 0, no time limit, denoise on. Camera lens: f-stop 0 (pinhole), focus 0 (camera target), shutter 0 (no blur).

## Tests

- Unit: `tests/unit/pathtraceLayouts.test.ts` (TS/WGSL record mirrors), `pathtraceIntersect.test.ts`, `pathtraceMath.test.ts`, `pathtraceRealtime.test.ts`, `pathtracePreviewScheduling.test.ts` (scheduler and budget), `pathtraceNativeSnapshot.test.ts`; export batching in `exportRenderSession.test.ts`, engine selection in `nativeSceneRenderer.test.ts`.
- Browser pages on a real WebGPU device, in `tests/browser/`: `pathtrace-check.html` (reference scenes), `pathtrace-realtime-check.html` (`?scenes=…&scales=…&animate=1&still=0`), `pathtrace-export-check.html` (export determinism), `pathtrace-kernels-check.html`, `pathtrace-preview-scheduling-check.html` (static-plane convergence, centre-first coverage, immediate visibility, invalidation, agreement with export batches) and `pathtrace-native-check.html` (native comparison).

## Debugging

- **Debug views** (import the module from the dev page; not on `window`): `setPtDebugView('albedo' | 'normal' | 'depth' | 'bvh-heatmap')` from `runtime/PathTraceRuntime.ts`.
- **Profiler:** `window.__PT_PROFILE__.set(true)`, then `__PT_PROFILE__.get()`: GPU milliseconds of scene build, integrator, ReSTIR, cache resolve and denoiser of a recent frame.
- **Status:** `getPtStatus('main')` (`runtime/ptStatus.ts`): engine, state, samples, render size, segments, BVH nodes, GPU bytes, measured nanoseconds per pixel sample. Not on `window` either. The toolbar chip's tooltip shows render size, GPU memory and nanoseconds per sample.

### Reference measurements

NVIDIA Blackwell laptop GPU, 1080p output, GPU shared with another renderer:

| Case | Result | Target |
|---|---|---|
| Knit Form, camera moving, scale 0.5 | 29–35 fps | ≥ 30 fps |
| Knit Form, camera moving, scale 0.67 | 17–21 fps | ≥ 20 fps |
| Animated yarn, Knit Form, scale 0.5 | 27 fps check page, 12–15 fps editor | ≥ 20 fps |
| Still image | clean after ~1 s, first OIDN after 2–5 s | ≤ 2 s |
| Export frame, 256 spp + OIDN | ~230–480 ns per pixel sample, 2–4 min per 1080p frame | ≤ 20 s |

### Native OptiX preview (development only)

In a dev build, a path-traced composition shows a **WebGPU / OptiX** toolbar button. OptiX hands the preview to the native helper, which keeps one CUDA/OptiX process, scene and acceleration structure alive. Camera updates use a 416-byte packet; changed fibres are uploaded and refit when their count stays constant. A still image accumulates to the sample target; camera motion lowers the resolution by measured render and transfer latency and restores the requested scale (up to 1920 × 1080) after 180 ms without changes. Work runs in centre-first tiles with one bounded batch in flight (8 ms GPU or 20 ms wall time). Initial frames and pending view changes keep responsive raster rendering until a matching native image arrives.

- Images travel through the authenticated local file transport; there is no shared GPU texture interop and no native denoising, so GPU-only benchmark timings do not predict the preview frame rate.
- One native preview at a time across helper connections. Switching back to WebGPU or raster, or closing the main preview, releases the worker.
- Unsupported geometry, HDR environment maps, render regions, debug views, more than 16 bounces, worker-thread rendering or helper errors use WebGPU; the chip's tooltip names the reason. Export stays WebGPU.

### Native OptiX comparison

The **OptiX test** button (dev builds, WebGPU backend) captures a paused fibre scene and compares one sample, then four or 16, with the native helper worker, without denoising. The WebGPU preview pauses meanwhile. Both use the same geometry, camera, hair BSDF, lights, bounce limit and sample sequence; the result shows linear RGB error, coverage error, GPU and wall time, native initialization, acceleration-structure build and transfer time. Both backends shift each fibre intersection into a ray origin near its segment before the quadratic, so thin distant fibres keep their precision; later paths can still differ, so the images are not bit-identical.

The worker uses OptiX RTX traversal with a CUDA round-cone intersection and shading. Supported inputs are world-space fibres and sphere, panel, distant and constant-environment lights; other geometry and HDR environment maps fail explicitly. Jobs have bounded samples, memory and runtime, one native render at a time. Setup and protocol: [native worker README](../../tools/native-helper/optix/README.md).
