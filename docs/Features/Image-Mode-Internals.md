# Image Mode internals

For developers and agents. User docs: [Image Mode](./Image-Mode.md).

## Architecture

An image document is an ordinary composition with `still: true` (`src/stores/mediaStore/types.ts`). Everything else is the video editor's model, seen as layers:

```text
Composition { still: true, width × height, duration 5 s }
  └─ video track 1 ── first clip = layer 1 (top)
  └─ video track 2 ── first clip = layer 2
  └─ …
Layers panel ── getImageLayers(tracks, clips, { still, time })
Image workspace ── factory layout factory-image-edit, no Timeline panel
```

- **Size and time.** The canvas size is the composition size. The duration is locked to `IMAGE_DOCUMENT_DURATION` (5 s, `src/services/imageDocument/imageLayers.ts`); the Image workspace never shows time. Layers span the whole duration.
- **Layers are tracks.** A layer is the first clip of a video track; track order is layer order, top to bottom. Undo, project storage, export, masks, effects, colour correction, the Properties inspector and the AI agent's timeline tools work unchanged.
- **Nesting.** An image document nests into a video composition like any composition. In the Video workspace it shows as a 5 s timeline whose layers are clips.
- **Workspace.** The factory layout `factory-image-edit` (`src/stores/dockStore/imageLayoutDefaults.ts`) is the **Image** button of the workspace bar: Tools strip at the left edge; Media, AI Studio, AI Segment at the left; the Preview as canvas in the centre; Layers and History above Properties, Coloring and Export at the right; rulers on; no Timeline panel. The Preview opens in 2D edit mode with the transparency grid: a preview with `initialEditMode` and no `initialEditCameraView` starts in canvas edit mode, while 3D layouts set a camera view and keep their camera edit views.
- **Layer sync without a timeline.** The workspace has no Timeline panel, so `EditorPlaybackRuntimeHost` (through `HeadlessLayerSync`) syncs the render layers that preview hit-testing and transform handles use.
- **Layers panel in every workspace.** The `layers` panel type (`src/components/panels/layers/`) is not image-specific. In an image document it lists every layer; in a video composition it lists the clip under the playhead on each video track and follows scrubbing (header **at playhead**). The Video workspace has it as a tab next to Properties.

## Key files

| Area | File |
|---|---|
| Layer derivation, track reuse | `src/services/imageDocument/imageLayers.ts` |
| Create, open, add layers, frame capture, PNG | `src/services/imageDocument/imageDocumentService.ts` |
| Workspace layout | `src/stores/dockStore/imageLayoutDefaults.ts` |
| Layers panel, child rows, new-image form | `src/components/panels/layers/` |
| Rulers and still zoom bar | `src/components/preview/PreviewRulers.tsx`, `previewRulerTicks.ts`, `PreviewCanvasZoomBar.tsx`, `usePreviewCanvasZoom.ts` |
| Guides | `src/services/compositionGuides.ts`, `src/components/preview/PreviewGuides.tsx`, `usePreviewGuideDrag.ts`, `previewGuideMath.ts` |
| Tools strip, canvas tools | `src/components/panels/tools/`, `src/stores/canvasToolStore.ts`, `src/services/canvasTools.ts`, `src/components/preview/usePreviewCanvasToolPointer.ts` |
| Layer sync without a Timeline panel | `src/components/common/HeadlessLayerSync.tsx`, `src/components/timeline/hooks/timelineLayerSyncOwners.ts` |

## Contracts and invariants

- **Persistence.** The `still` flag is saved with the composition (`projectCompositionSerialization.ts`, `loadTimelineHydration.ts`, repository field classification), and so are the guides.
- **Adding layers.** New layers go above the selected layer. A fresh document's empty default tracks are reused before new tracks are created. In an image document a layer spans the document; in a video composition the new clip starts at the playhead. `addSolidLayer` uses `#808080`.
- **Deleting layers.** `deleteImageLayer` removes the clip; in an image document its now-empty track goes with it. It refuses locked layers and always keeps at least one video track.
- **Background.** A white or black background is a solid layer named `Background` at the bottom; transparent adds none.
- **Opacity** in the panel writes through `setPropertyValue`, so it respects keyframes. Blend mode writes `transform.blendMode` (reset: `normal`).
- **Child rows** show the clip's `masks` and `effects`, the same data as the Properties tabs. Effects reorder with `reorderClipEffect`; a click opens the matching Properties tab (`openLayerProperties`).
- **New image.** Presets from Full HD to A4 at 300 dpi, or a custom size of 1 to 16384 px per side; background white (default), black or transparent.
- **Save as PNG** renders the composition at full resolution with transparency (`captureCompositionFrameBlob(time, 'png')`) and downloads it.
- **Image from this frame / current frame** renders the active composition at the playhead to a PNG, imports it with `forceCopyToProject` and opens it as a new image document. **Edit as Image** (Media panel context menu of an image file) creates a document at the photo's size with the photo as its first layer.
- Opening an image document from the Media panel switches to the Image workspace. Opening a video composition while in the Image workspace adds no Timeline panel; Layers shows its playhead layers instead.
- Layer groups are not shown, although tracks already carry `parentTrackId`. The Medium and Mobile modifiers apply their own arrangements, which include a timeline, over the Image workspace.

## Tests

- `tests/unit/imageDocumentLayers.test.ts` – layer derivation and track reuse.
- `tests/unit/previewRulerTicks.test.ts`, `tests/unit/previewGuides.test.ts` – rulers and guides.
- `tests/unit/timelineLayerSyncOwners.test.tsx` – layer sync without a Timeline panel.
- `tests/unit/ToolsPanel.test.tsx`, `tests/unit/dockPanelSizing.test.ts` (Tools width), `tests/unit/dockStoreLayouts.test.ts` (Image layout).
- `tests/unit/projectCompositionDurationPersistence.test.ts` – the still flag and guides.

## Debugging

- `Logger.enable('LayersPanel,ImageDocument')`: `LayersPanel` logs failed panel actions (adding dropped or image layers, frame capture, PNG export); `ImageDocument` logs refused deletes of locked layers, skipped non-picture files and Edit as Image failures.
- An image document is a normal composition to the AI tools: `getTimelineState` shows its tracks and clips, one layer per video track.
- When handles in the canvas do not react in the Image workspace, check that the headless layer sync owns the layers (`timelineLayerSyncOwners.ts`).
