# Masks internals

For developers and agents. User docs: [Masks](./Masks.md), [Draw and edit masks](./Masks-Drawing.md) and [Mask settings](./Masks-Settings.md).

## Architecture

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 170" role="img" aria-labelledby="masks-internals-flow-title">
<title id="masks-internals-flow-title">Masks are stored on the clip as ClipMask arrays. Keyframes are evaluated, maskRenderer rasterises the enabled closed masks into one mask texture per layer, and the compositor or the 3D plane pass samples it in layer-local UV.</title>
<rect class="docs-diagram-clip--alt" x="10" y="20" width="140" height="70" rx="4" />
<text x="22" y="48">clip.masks</text>
<text class="docs-diagram-muted" x="22" y="72">ClipMask[]</text>
<rect class="docs-diagram-clip" x="170" y="20" width="140" height="70" rx="4" />
<text x="182" y="48">mask.* keys</text>
<text class="docs-diagram-muted" x="182" y="72">evaluated</text>
<rect class="docs-diagram-clip" x="330" y="20" width="140" height="70" rx="4" />
<text x="342" y="48">maskRenderer</text>
<text class="docs-diagram-muted" x="342" y="72">CPU raster</text>
<rect class="docs-diagram-clip--alt" x="490" y="20" width="140" height="70" rx="4" />
<text x="502" y="48">mask texture</text>
<text class="docs-diagram-muted" x="502" y="72">per layer</text>
<path class="docs-diagram-playhead" d="M150 55 L170 55" />
<path class="docs-diagram-playhead" d="M310 55 L330 55" />
<path class="docs-diagram-playhead" d="M470 55 L490 55" />
<text x="330" y="125">Compositor (clampedUV) · PlanePass (3D)</text>
<path class="docs-diagram-playhead" d="M560 90 L560 110" />
<text class="docs-diagram-muted" x="330" y="150">preview, nested and export alike</text>
</svg>
<figcaption>From the saved shape to the GPU.</figcaption>
</figure>

- **State.** Masks are `ClipMask[]` on the timeline clip (`src/types/masks.ts`): `id`, `name`, optional `purpose` (`crop` for the Cropping section), `vertices`, `closed`, `opacity` (stored, not rendered or shown), `feather`, `edgeFeathers`, `featherOffset`, `featherBalance`, `featherQuality`, `inverted`, `mode` (`add`, `subtract`, `intersect`), `expanded`, `position`, `rotation`, `enabled`, `compositeEnabled` (optional, default true), `visible`, `outlineColor`. A `MaskVertex` stores its handles and `handleMode` (`none`, `mirrored`, `split`).
- **Editing.** `MasksTab.tsx` and `masksTab/` hold the panel; `MaskOverlay.tsx` and the `useMask*` hooks in `src/components/preview/` the Preview overlay. `MaskEditMode` is `none`, `drawing`, `editing`, `drawingRect`, `drawingEllipse` or `drawingPen`. Geometry lives in normalized layer-local UV and is projected through the active layer transform (2D and 3D); pointer input is unprojected back. Projection uses the original media size, so proxies do not change the outline; live canvas sources use their current size. The SVG overlay is sized to the displayed canvas, not the preview wrapper.
- **Rasterising.** `src/utils/maskRenderer.ts` draws the enabled, closed masks with three or more vertices into one CPU mask: if the first mask is Subtract or Intersect, it starts from white; each mask is feathered and inverted on its own before it is combined by its mode, so a later Subtract still cuts into an earlier feathered Add. Per-mask `opacity` is ignored. `featherQuality` picks the blur resolution. Before blurring, each feathered mask is drawn with its real geometry into a margin around the frame (three times its feather, at most 2048 px), and only the frame part is kept: the blur treats everything outside its canvas as empty, so a shape that reaches past the frame used to fade at every frame border it touched (a Barn Door or a full-frame mask kept a soft rim of the clip below). Feather now softens only the mask's own edges.
- **Rendering.** `LayerBuilderService` sets `maskClipId` on a layer with enabled masks; `MaskTextureManager` holds the textures and falls back to white. The compositor samples the mask in layer-local `clampedUV`, so the mask follows position, scale, rotation and perspective. Export layers set the same id, and `ExportMaskTextures` builds full-resolution textures for WebCodecs, FFmpeg and single-frame export before each pass. A 2D clip promoted to a 3D plane passes its mask texture to `PlanePass.wgsl` (`NativeSceneRenderer`).
- **Effect inputs.** `compositeEnabled: false` keeps a mask out of the clip composite while an effect can still select it (the render option `purpose: 'effect'` in `maskRenderer`, not `ClipMask.purpose`). Slit Scan's protection mask is the main user. A missing mask reference falls back to no protection.
- **Crop mask.** The Cropping section of the Transform tab creates one closed rectangle with `purpose: 'crop'`, mode Intersect and a hidden outline. Left, right, top and bottom rebuild its rectangle, softness maps to feather, and it stays last in compositing order.

## Key files

| Area | Files |
|---|---|
| State and keys | `src/types/masks.ts`, `src/stores/timeline/maskSlice.ts`, `keyframeSlice.ts` |
| Panel | `src/components/panels/properties/MasksTab.tsx`, `masksTab/` |
| Preview overlay | `src/components/preview/MaskOverlay.tsx`, `useMaskVertexDrag.ts`, `useMaskEdgeDrag.ts`, `useMaskDrag.ts`, `useMaskBoundsResize.ts`, `useMaskShapeDraw.ts`, `maskEdgeDragMath.ts` |
| Raster and GPU | `src/utils/maskRenderer.ts`, `maskTransform.ts`, `src/engine/texture/MaskTextureManager.ts`, `src/hooks/engine/useEngineMaskTextureSync.ts` |
| Export and 3D | `src/engine/export/ExportMaskTextures.ts`, `src/services/compositionRender/layerEvaluation.ts`, `src/engine/native3d/NativeSceneRenderer.ts`, `src/engine/native3d/shaders/PlanePass.wgsl` |
| AI tools | `src/services/aiTools/definitions/masks.ts`, `handlers/masks.ts` |

## Contracts and invariants

- **Keyframe paths.** `mask.{maskId}.path` holds the whole shape (vertices, handles, handle modes, closed). Numeric keys: `mask.{maskId}.feather`, `.featherOffset`, `.featherBalance`, `.featherQuality`, `.rotation`, and per edge `mask.{maskId}.edge.{fromVertexId}->{toVertexId}.feather`; project files remap the edge part through vertex indexes so animated edge feather survives a reload. `mask.{maskId}.position.x/y` stay supported for automation but are not shown in the tab.
- **Path recording.** Editing a vertex, handle, edge, the bounds box or nudging records a path key when the Mask Path diamond is armed or path keys exist. A whole-mask drag moves `position` for a static mask and translates the vertices (with a path key) otherwise.
- **Topology morph.** Path keys with different vertex counts interpolate by growing or collapsing temporary vertices along the surviving Bezier segments; a one-vertex source collapses them to its anchor. `closed` switches at the destination key.
- **Transient drags.** Vertex, handle, edge and whole-mask drags show a transient evaluated mask: the overlay and mask-consuming effects (Slit Scan protection) follow every frame, at reduced texture resolution and feather quality, without touching cached layers. Project data, keys, cache invalidation and undo are committed once on pointer up, then the full-resolution texture returns. Layer-transform drags reuse the existing clip-local mask texture.
- **Shared drag math.** Edge constraints (Shift straight, Ctrl/Cmd align neighbours) are pure functions in `maskEdgeDragMath.ts` (`buildMaskEdgeDragUpdates`), and the handle-angle snap is `constrainHandleDelta`; the phone editor's pen buttons use the same rules.
- **Clipboard.** Copying a mask copies every `mask.{maskId}.*` key; pasting creates a new id, remaps the keys and keeps their times relative to the target clip start. Deleting a mask removes its keys and recording flags.
- **Undo.** Mask-only changes are debounced by one second of idle time, so a slider drag is one history step.
- **Overlay sizing.** Outlines and handles keep screen-stable sizes in normal and navigation zoom; dense paths shrink vertex markers and hit areas based on neighbour spacing. Vertex hit areas sit above edge hit areas. Dense contours prepare their transform once per geometry batch; unrotated masks skip centre scans.
- **Navigation.** With the Masks tab active, preview Edit Mode (`Tab`) is navigation only: wheel zoom and Alt/middle-button pan, no layer handles.

## Tests

```bash
npx vitest run tests/unit/maskClipboard.test.ts tests/unit/maskEdgeFeather.test.ts \
  tests/unit/maskFrameEdgeFeather.test.ts \
  tests/unit/maskFeatherProfile.test.ts tests/unit/maskBoundsGeometry.test.ts \
  tests/unit/maskVertexDragGeometry.test.ts tests/unit/maskVertexSizing.test.ts \
  tests/unit/maskWholeDragCommit.test.ts tests/unit/maskOverlayProjectionPlans.test.ts \
  tests/unit/maskRasterCache.test.ts tests/unit/maskTextureManagerLifetime.test.ts \
  tests/unit/maskGeometryPerformance.test.ts tests/unit/resolveCropMask.test.ts \
  tests/unit/slitScanMaskRuntime.test.ts tests/unit/useEngineMaskTextureSync.test.tsx \
  tests/unit/phoneMaskPen.test.ts tests/unit/phoneMaskGeometry.test.ts
```

## Debugging

- A mask that cuts nothing: check `enabled`, `closed`, at least three vertices and `compositeEnabled` on the clip's `masks`; `maskRenderer` skips any mask that fails one of them.
- A mask that lags behind the clip in the preview: the layer's `maskClipId` and the texture in `MaskTextureManager` (`useEngineMaskTextureSync`).
- The AI tools `getMasks`, `addRectangleMask`, `addEllipseMask`, `addMask`, `removeMask`, `updateMask`, `addMaskPathKeyframe`, `addVertex`, `removeVertex` and `updateVertex` reach the same store actions as the panel.
