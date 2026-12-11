[Back to Browser 3D Scan](./3D-Scan.md)

# 3D Scan internals

For developers and agents. User docs: [Browser 3D Scan](./3D-Scan.md) and [Camera Solve](./3D-Scan-Camera-Solve.md).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 780 190" role="img" aria-labelledby="scan-arch-title">
<title id="scan-arch-title">Photos, video frames or a timeline clip become project sources; the OpenCV camera solver writes a COLMAP dataset; that dataset feeds the sparse preview, the camera track and stabilization, and Brush training, whose snapshots and final PLY enter the normal Gaussian splat path</title>
<defs><marker id="scan-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="65" width="130" height="56" rx="6"/><text x="75" y="89" text-anchor="middle">sources</text><text x="75" y="109" text-anchor="middle" class="docs-diagram-muted">RAW/scan-sources</text>
<rect class="docs-diagram-clip" x="170" y="65" width="130" height="56" rx="6"/><text x="235" y="89" text-anchor="middle">camera solve</text><text x="235" y="109" text-anchor="middle" class="docs-diagram-muted">OpenCV worker</text>
<rect class="docs-diagram-clip" x="330" y="65" width="120" height="56" rx="6"/><text x="390" y="89" text-anchor="middle">COLMAP</text><text x="390" y="109" text-anchor="middle" class="docs-diagram-muted">dataset ZIP</text>
<rect class="docs-diagram-clip--alt" x="490" y="5" width="150" height="50" rx="6"/><text x="565" y="35" text-anchor="middle">sparse preview</text>
<rect class="docs-diagram-clip--alt" x="490" y="68" width="150" height="50" rx="6"/><text x="565" y="98" text-anchor="middle">camera · stabilize</text>
<rect class="docs-diagram-clip--alt" x="490" y="131" width="150" height="50" rx="6"/><text x="565" y="161" text-anchor="middle">Brush training</text>
<rect class="docs-diagram-clip" x="670" y="65" width="100" height="56" rx="6"/><text x="720" y="89" text-anchor="middle">splat</text><text x="720" y="109" text-anchor="middle" class="docs-diagram-muted">import path</text>
<g stroke="currentColor" stroke-width="1.5" fill="none" marker-end="url(#scan-arch-arrow)">
<path d="M140 93 L166 93"/><path d="M300 93 L326 93"/><path d="M450 85 L486 32"/><path d="M450 93 L486 93"/><path d="M450 101 L486 154"/><path d="M640 30 L676 80"/><path d="M640 156 L676 108"/>
</g>
</svg>
<figcaption>Everything between the sources and the splat import runs in the browser.</figcaption>
</figure>

The dockable **3D Scan** panel (`'3d-scan'` in `src/types/dock.ts`, listed under View → Panels → Core) has two workspaces that share one project-backed COLMAP dataset: **Gaussian Splat** (`GaussianSplatWorkspace` in `ThreeDScanPanel.tsx`) and **Camera Solve** (`CameraSolveWorkspace.tsx`).

- **Sources.** `ScanSourceManager` keeps original photo bytes as required project artifacts under the logical `RAW/scan-sources/` namespace, with `manifest.json` recording names, order and source timing. They are part of repository persistence, not reproducible cache. Each completed video frame is saved before extraction advances; reopening restores the list, including unfinished capture sets. Failed writes stay visible with Retry and are never reported as saved. Removing photos retires only the generated project copies.
- **Frame extraction** uses a muted local `HTMLVideoElement`, waits for `canplaythrough`, seeks each sample and encodes through a temporary canvas at original decoded resolution (no 1600-pixel cap). If the browser rejects the video or reports no image size (audio-only playback of unsupported H.265), extraction uses the shared source frame service with the HEVC native/WASM fallback: one source lease per job, each borrowed frame copied before encoding, its real source timestamp recorded. Container rotation is applied, so portrait recordings keep their orientation.
- **Camera solve.** `cameraSolvingManager` owns sampling and reconstruction as a persistent background job (switching panels or layouts does not cancel it); `CameraSolveJobOverlay` (mounted in `App.tsx`) shows progress and Cancel. ORB features are extracted with OpenCV.js in a dedicated worker (`public/workers/opencv-feature.worker.js`, client `sfm/opencvFeatureClient.ts`; about 13.3 MB uncompressed, loaded only for a solve), views are matched and a sparse camera/point model is reconstructed (`sfm/`). The result is saved as a COLMAP ZIP plus manifest and restored after layout changes or reloads.
- **Outputs.** `cameraSolveTimelineOutputs.ts` builds the camera clip (six pose curves with robust trajectory smoothing, `cameraSolvePathSmoothing.ts`, every key on the composition/source FPS grid) and the stabilization (position, roll and crop keyframes on the source clip, one undo step). `colmapSparsePreview.ts` converts `points3D` into a coloured binary PLY for the rough preview, imported through the normal splat path with a camera when needed.
- **Training.** `brushTrainingManager` runs the Apache-2.0 [Brush](https://github.com/ArthurBrussee/brush) `brush-js` runtime at revision `8b7f5c6c0638892204b540d9aced219f62fc2192` in a worker, loaded only on **Start GPU training** and not part of the initial bundle (about 26 MB in the cache, about 6.7 MB compressed transfer; attribution and licence in `public/wasm/brush/`). The MasterSelects build adds a host-only `Training.exportPly()` binding to Brush's `brush_serde::splat_to_ply`; the training algorithm is unchanged.
- **Live timeline splat.** `BrushTimelineSplat` keeps job logic independent of editor stores; `brushTimelineSplatRuntime` supplies store access, and render requests go through `renderHostPort` to the selected render host.

## Key files

| Area | Location |
|---|---|
| Panel | `src/components/panels/three-d-scan/` |
| Progress overlay | `src/components/common/CameraSolveJobOverlay.tsx` |
| Sources, frames | `src/services/photogrammetry/ScanSourceManager.ts`, `scanSource*.ts`, `videoFrameSampler.ts` |
| Camera solve | `src/services/photogrammetry/cameraSolv*.ts`, `sfm/` |
| COLMAP | `colmapDataset.ts`, `colmapDatasetArchive.ts`, `colmapSparsePreview.ts` |
| Training | `brushTrainingManager.ts`, `brushTraining.worker.ts`, `brushTrainingContract.ts`, `brushRuntime.ts` |
| Live splat, checkpoints | `BrushTimelineSplat.ts`, `BrushCheckpointSession.ts`, `brushCheckpointStorage.ts` |
| Capability | `scanCapability.ts` |

## Contracts and invariants

### Sources and sampling

- Duplicate and unsupported files are skipped. A photo is `good` when its short edge is at least 720 px and it has at least 0.8 MP; smaller ones are kept with a warning, decode failures are errors. **Solve camera poses locally** needs 20 good photos; the solver itself refuses fewer than 8 decodable ones.
- Camera Solve sampling presets: Fast 24, Balanced 48 (default), Detailed 72, Maximum stable 96, never more than the clip has frames and at least 8 (`cameraSolveQuality.ts`). Resolution presets: Efficient 512 / 960 px, Balanced 720 / 1600 px (default), High 960 / 1920 px, Full source (up to 8192 px) / 960 px solve. The Gaussian Splat workspace solves photos at 720 px (512 px on mobile).
- With a known source FPS, sample times and pose keyframes land on exact source/timeline frame boundaries; lower presets interpolate between solved frames. The source trim (in/out) is respected.
- Camera matching uses reduced working images; training uses its preset's resolution. Original extraction does not override either budget.
- Every extension of a 3D feature track is validated against its projected image position. A feature cannot move between points and a point cannot own two features in one view; conflicting tracks fail explicitly instead of entering training.

### Datasets

- A dataset needs `images/` and a complete binary or text model in `sparse/0/` (or `sparse/` directly): `cameras`, `images`, `points3D` as `.bin` or `.txt`. The image count is validated.
- Dataset ZIPs are extracted in memory, capped at 512 MiB and 20 000 entries; extracted files stay in panel-local runtime state. `colmapDataset.ts` also supports a File System Access directory handle, but the panel offers no folder picker; ZIP is the only UI path.
- Completed Camera Solve datasets are required RAW artifacts, rediscovered when the project opens; a solve found only in the cache is moved into RAW on first read. An unfinished solve is a runtime job only.

### Training

Presets live in `BRUSH_PRESET_CONFIG` (`brushTrainingContract.ts`):

- **Draft** (`preview`, default): 500 steps, 720 px, every 4th frame, at most 48 frames, 40 000 splats, 256 MiB scene cache.
- **Mobile** (preselected on mobile devices): 1 200 steps, 720 px, every 3rd, 72 frames, 60 000 splats, 192 MiB.
- **Balanced**: 3 000 steps, 960 px, every 2nd, 120 frames, 100 000 splats, 512 MiB.
- **Quality**: 6 000 steps, 1080 px, every frame, 180 frames, 120 000 splats, 768 MiB.

- Training requires WebGPU and the `subgroups` adapter feature (`scanCapability.ts`); without it the button is disabled with a reason, and rough preview and splat import stay available. Pause applies back-pressure by stopping the training stream instead of spinning work in the background.
- Binary COLMAP datasets are normalized from the fixed sparse point cloud, so every snapshot, checkpoint and final export of one run shares one transform. The Training Camera uses the loader's COLMAP-to-editor conversion only once (the PLY is not flipped again); existing camera clips are kept. Another composition aspect ratio widens or narrows the view; it does not rescale the model.

### Live splat and checkpoints

- The first snapshot is imported as `<dataset>-training.ply` and placed on a new track with a Training Camera at the first captured pose. About every five seconds, while the clip is in the active composition and the tab is visible, a new snapshot replaces the clip's GPU scene in place; clip, settings and scene camera stay untouched. The previous scene stays visible until the next is parsed, and a stale intermediate load never overwrites a newer scene. Only the first and final snapshot become Media items; updates in between are runtime-only and outside project history.
- Snapshots are serialized between training batches, also while paused, so readback never borrows the WASM instance during a step. Update errors are shown and do not cancel training.
- On completion the final PLY enters Media as `<dataset>-trained.ply` before the live clip switches to it; the `-training.ply` item is removed when no other clip uses it. Deleting the live media item stops placement; **Show on timeline** brings it back. After a reload a restored checkpoint updates an existing `-training.ply` clip but never adds one by itself.
- Checkpoints are required `RAW/scan-training/` project data, saved about every 15 seconds independently of the visible panel and on pause and completion. The manifest is published only after both the exact training dataset and the immutable PLY checkpoint exist. Save failures stay visible with **Retry save**.
- Reload restores a matching checkpoint as paused or a completed splat for preview and export. Changed source photos invalidate an older checkpoint. **Resume** reloads the saved splats as Brush `init.ply` at the saved `start-iter`; Brush reinitializes its optimizer, so this is model/iteration resume, not a bit-exact restore.
- Switching editor tabs, hiding Preview or unmounting the panel does not stop either job; only an explicit dataset change, reset, cancel or project switch replaces the training owner.

## Tests

- `tests/unit/threeDScanPanelRegistration.test.ts`, `scanSourceAnalysis.test.ts`, `scanSourcePersistence.test.ts`, `scanVideoDecoding.test.ts`: panel, source analysis, persistence and video decoding.
- `cameraSolvingGeometry.test.ts`, `cameraSolveTimelineOutputs.test.ts`: geometry, trajectory filtering, FPS-aligned outputs and undo.
- `colmapDatasetArchive.test.ts`, `colmapSparsePreview.test.ts`: ZIP extraction, virtual directories and sparse PLY.
- `brushRuntime.test.ts`, `brushTrainingManager.test.ts`, `brushLivePreview.test.ts`, `brushTimelineSplat.test.ts`, `scanCheckpointStorage.test.ts`, `scanSplatTimeline.test.ts`, `stabilizeBrushPly.test.ts`: WebGPU feature negotiation, training jobs, live splat and checkpoints.

## Debugging

- The panel's status bar names the selected adapter and why training is unavailable; the training section shows Brush warnings.
- Reference data set for live checks: a 10.2-second timeline video gives a 31-view binary COLMAP model with about 10 000 sparse points, whose PLY loads through the native shared-scene renderer. A slowdown right after code changes usually is stale HMR decoder or render state; reload before measuring.
- **Properties → Tracking** uses the same browser solver with decoded frame timestamps and a sparse mesh for markers on reconstructed ground, without a camera clip or dense reconstruction: [Surface Tracking](./Surface-Tracking-3D.md#3d-camera-and-ground-mesh).
