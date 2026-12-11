# Surface Tracking internals

For developers and agents. User docs: [Surface Tracking](./Surface-Tracking.md).

How surface, object and 3D tracks are stored, computed and rendered.

## Architecture

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 200" role="img" aria-labelledby="tracking-internals-title">
<title id="tracking-internals-title">The Tracking tab edits PlanarTrack data on the source clip. Workers compute samples from decoded frames. Each track is published as a TrackingAsset. Ordinary clips hold a TrackingBinding to an asset, which the compositor resolves per frame.</title>
<defs><marker id="tracking-internals-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-lane" x="10" y="20" width="190" height="70" rx="6" />
<text x="22" y="46">Tracking tab</text>
<text x="22" y="68" class="docs-diagram-muted">useTrackingWorkspace</text>
<rect class="docs-diagram-clip" x="230" y="20" width="180" height="70" rx="6" />
<text x="242" y="46">source clip</text>
<text x="242" y="68">planarTracks[]</text>
<rect class="docs-diagram-lane" x="440" y="20" width="190" height="70" rx="6" />
<text x="452" y="46">workers</text>
<text x="452" y="68" class="docs-diagram-muted">OpenCV, SlimSAM</text>
<rect class="docs-diagram-clip--alt" x="230" y="120" width="180" height="70" rx="6" />
<text x="242" y="146">TrackingAsset</text>
<text x="242" y="168">trackingStore</text>
<rect class="docs-diagram-highlight" x="440" y="120" width="190" height="70" rx="6" />
<text x="452" y="146">linked clip</text>
<text x="452" y="168">trackingBinding</text>
<path class="docs-diagram-playhead" d="M200 55 L228 55" marker-end="url(#tracking-internals-arrow)" />
<path class="docs-diagram-playhead" d="M440 55 L412 55" marker-end="url(#tracking-internals-arrow)" />
<path class="docs-diagram-playhead" d="M320 90 L320 118" marker-end="url(#tracking-internals-arrow)" />
<path class="docs-diagram-playhead" d="M410 155 L438 155" marker-end="url(#tracking-internals-arrow)" />
</svg>
</figure>

- **State.** A source video clip holds `planarTracks: PlanarTrack[]` (`src/types/planarTracking.ts`). Times are source PTS, points are source-normalized. A track has `samples` (quad, optional object `contour`/`detailContour`, `confidence`, `manual`, `objectPrompts`), `occlusions`, overlay style, optional `object`, and optional `terrain` (`src/types/terrainTracking.ts`).
- **Editing.** All writes go through `editSurfaceTracks` (`surfaceTrackEditing.ts`), one history step each. It republishes changed tracks as assets. Track, solve and Overlay import capture the original track and abort the commit if it changed meanwhile ("Tracking changed during the operation"; selection uses its own message). The main-tab **Import 3D** has no such check.
- **Assets.** `publishTrackingAsset` mirrors a track into `trackingStore` as a `TrackingAsset` (`src/types/trackingAsset.ts`) with source media, source clip and composition ids and a revision. The Media panel lists them; `requestTrackingAssetAction` (`open`, `use`, `scene-3d`) dispatches a window event that `useTrackingAssetActions` handles once in the app shell.
- **Bindings.** An ordinary clip gets `trackingBinding` (`src/types/trackingBinding.ts`): `assetId`, `mode` (`follow` or `surface`), `point`, `offset`, optional `placement`, `targetVideoClipId` (same-composition video whose displayed PTS drives it) or `sourceStart`. `bindClipToTrackingAsset` creates it; `isTrackingBindingEligibleClip` decides which clips qualify. Older `terrainAttachment`/`terrainScreenAnchor` fields are still read.
- **Rendering.** `Compositor.ts` resolves bindings per frame through `resolvePlanarTrackingProjection` and `resolvePlanarTrackingScreenAnchor` (`trackingBindingRender.ts`). Overlay markers are surface effects appended per frame (`surfaceEffects.ts`). Missing samples or camera poses hide the result for that frame; nothing is interpolated across gaps.
- **Surface tracking.** `trackSurface.ts` runs `public/workers/planar-tracking.worker.js` (OpenCV WASM) on frames from `surfaceFrameReader.ts`, capped at 1,800 frames per pass. A pass replaces all samples in its range (`replaceSamples` in `surfaceGeometry.ts`), manual ones included. For object tracks, `refineObjectSamples` instead keeps manual samples in the range as anchors and blends tracked frames towards them.
- **Object tracking.** `selectObject.ts` runs SlimSAM (`Xenova/slimsam-77-uniform`) in `objectSelection.worker.ts`; the model is fetched on first use. `objectEnclosure` reduces the detail contour to the requested points (3–64, `MAX_OBJECT_POINTS`) with padding. `trackObject.ts` runs `public/workers/object-tracking.worker.js`. `createObjectMask` (`objectMask.ts`) writes a `ClipMask` with `compositeEnabled: false` and per-frame path keys.
- **3D.** `solveTerrain.ts` extracts 8–180 frames and solves them through the photogrammetry solver (`solveScanCameras` in `src/services/photogrammetry/cameraSolvingRuntime.ts`, 960 px frames), then builds a sparse ground (`terrainModel.ts`, at most 72 vertices and 128 triangles). `denseTerrainImport.ts` parses `.msterrain.json` (version 1 `masterselects-terrain` envelope, up to 100 MB, up to 500 footsteps). `createTrackingScene.ts` builds a composition with camera clips and a GLB mesh; lenses the scene camera cannot represent need `allowApproximateCamera`.

## Key files

| Area | Files |
|---|---|
| Tracking tab | `src/components/panels/properties/surfaceTracking/` |
| Preview overlays | `src/components/preview/tracking/` |
| Surface, 3D, assets, bindings | `src/services/planarTracking/` |
| Object selection and tracking | `src/services/objectTracking/` |
| Stores | `src/stores/trackingStore.ts`, `trackingEditorStore.ts` |
| Workers | `public/workers/planar-tracking.worker.js`, `object-tracking.worker.js`, `src/services/objectTracking/objectSelection.worker.ts`, photogrammetry camera solving |
| Project packaging | `src/services/project/core/packageTerrainGeometry.ts` |

## Contracts and invariants

- **No runtime handles** in `PlanarTrack`, `TrackingAsset` or `TrackingBinding`; decoded frames and workers live only in the services.
- **Source time.** Samples keep decoded PTS and duration. Tracks without `duration` are legacy nominal-FPS estimates; the Overlay section asks to retrack them.
- **Cancellation keeps data.** Every job takes an `AbortSignal`; aborting or failing leaves the previous track untouched.
- **Locked tracks and export** block edits (`locked` in the workspace and connection controls).
- **Persistence.** Tracks save with the clip; dense meshes are packaged separately as `Geometry/terrain/<id>.json.gz`.
- **Footstep HUD values are fictional** (`footstepPresentation`, `footstepInterlude`); the UI says so.

## Tests

Targeted vitest files in `tests/unit/`: `planarTracking`, `planarTrackingWorker` (`.mjs`), `objectTracking`, `objectTrackingOverlay`, `objectTrackingWorker` (`.mjs`), `useTrackingWorkspace`, `TrackingConnectionControls`, `TrackingGeometryPreview`, `trackingAssets`, `trackingAssetMediaIntegration`, `trackingBindingAuthoring`, `trackingBindingRender`, `trackingPreviewTransform`, `trackingEffectTimelineTime`, `terrainTracking`, `terrainSurfaceMesh`, `terrainProjectionCamera`, `terrainScreenAnchor`, `terrainLayerBindings`, `terrainHistoryMemory`, `terrainCompositionRestore`, `denseTerrain`, `linkedTerrainGeometry`, `createTrackingScene`, `editableTerrainSequence`, `footstepCandidates`, `footstepDecisions`, `nativeFootprintDesign`, `nativeTerrainGraphics`, `nativeTerrainSchedule`, `slitScanTrackingRecovery`.

## Debugging

- The status line under the Tracking tab shows every stop reason ("Stopped: …"); the same text is the job's error.
- A frame without a sample or camera pose hides the result. Check the coverage bar and the sample count before suspecting the renderer.
- Workers load OpenCV WASM from `public/wasm/opencv/`; "OpenCV tracking functions unavailable" means it did not load.
