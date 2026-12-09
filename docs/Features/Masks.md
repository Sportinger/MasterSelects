# Masks

A mask cuts a clip down to a shape you draw: a rectangle, an ellipse or a free pen path, with a soft edge (feather), invert and an animatable path. Draw one in the clip's **Masks** tab in Properties; while that tab is open, `R`, `E` and `P` pick the rectangle, ellipse and pen tools (with the Tools panel open they also work after clicking the Preview). Animation: [Keyframes](./Keyframes.md).

Masks are vector shapes per clip, edited on an overlay in the Preview with selectable points and Bezier handles, and composited on the GPU.

## At A Glance

- Masks are stored on timeline clips as `ClipMask[]`.
- The properties panel exposes rectangle, ellipse, and pen creation.
- The preview overlay supports vertex selection, handle mode toggles, edge insertion, edge dragging, and whole-mask dragging.
- Mask drawing and editing can extend into preview pasteboard space outside the visible content.
- Mask navigation preserves the composition aspect ratio and uses the same neutral pasteboard around it as the regular transform editor, keeping the composition boundary visible while zooming and panning.
- Mask outlines and handles keep screen-stable sizes in both normal and mask-navigation preview zoom. Dense paths use smaller vertex markers and hit areas based on neighboring points' screen spacing. Zooming in restores larger markers; a hovered or individually selected point remains emphasized.
- Dense mask contours prepare their transform once per geometry batch, including raster generation. Unrotated masks skip center scans. Preview hover and vertex-selection changes reuse the current interpolated mask geometry instead of cloning its keyframe paths again.
- Whole-mask dragging uses an internal mask offset for static masks. When `Mask Path` recording is active or path keyframes exist, it translates the vertices and records the path instead.
- Mask outlines are projected through the active layer transform, so 2D and 3D movement, scale, and rotation keep the editable overlay aligned with the rendered mask.
- Proxy video and image dimensions do not change mask outline geometry: projection uses the original media dimensions, matching compositing. Live canvas sources follow their current canvas size.
- When the mask tab is active, the normal preview Edit Mode toggle becomes navigation-only: wheel zoom and Alt/MMB pan stay available, but layer transform handles are disabled.
- Mask outlines are only shown while the mask tab is open. Opening the tab activates the current mask for editing; leaving the tab hides the overlay again.
- Mask path animation is exposed as one `Mask Path` keyframe diamond, not separate vertex X/Y diamonds.
- The active mask can be copied and pasted to another selected clip together with its mask keyframes, keeping keyframe times relative to the target clip start.
- Mask rows can be moved up or down to change mask compositing order.
- **Mask usage** separates clip compositing from effect inputs. Choose **Effect input only** to keep a mask available for an effect without cutting the clip alpha; **Composite + effect input** retains normal compositing. Existing masks keep normal compositing by default.
- **Slit Scan object stabilization** can track a selected object mask in both directions and create a separate, static reference-space protection mask. Set **New mask feather** before tracking (default 30 px); the generated mask automatically uses **Effect input only**. Its interior keeps the current time while the surrounding image receives time displacement. Adjust its feather in Slit Scan or its geometry in Masks. Recreate it after changing the stabilization reference. See [Effect system](./Effect-System.md#slit-scan).
- Individual mask edges can be selected and given their own edge feather value.
- The registered AI tool surface can inspect, create, remove, and update masks and vertices, including whole-path keyframes.
- Mask changes are serialized with the project.

## Data Model

`ClipMask` includes:

- `id` and `name`
- optional semantic `purpose` (`crop` for the Resolve cropping mask)
- `vertices`
- `closed`
- `opacity` (persisted, not rendered or exposed in the active panel)
- `feather`
- `edgeFeathers`
- `featherQuality`
- `inverted`
- `mode`
- `expanded`
- `position`
- `enabled`
- `compositeEnabled` (optional, defaults to true for existing projects)
- `visible`
- `outlineColor`

`MaskMode` is `add`, `subtract`, or `intersect`.
`enabled` controls whether a mask contributes to the rendered mask texture.
`compositeEnabled: false` excludes the mask from clip compositing while allowing an effect to explicitly select it. It does not disable mask editing, animation, inversion, or feathering. Effect selection remains independent of this setting; choosing effect-only usage alone does not apply an effect. The built-in crop mask always uses its normal crop controls.
`visible` controls only the preview overlay outline and edit handles.
Deleting a mask selected as Slit Scan protection makes the effect continue without that protection. Undo restores the mask connection; a missing mask reference in a loaded project also falls back to no protection.
`outlineColor` controls the SVG stroke color used for that mask in the preview overlay.
Each `MaskVertex` can store `handleMode` as `none`, `mirrored`, or `split`.
Per-mask inversion is baked into the generated mask texture before GPU compositing, so mixed normal/inverted masks on the same clip do not rely on a clip-wide inversion flag.

## Creating Masks

The properties panel exposes three creation flows:

- Rectangle mask
- Ellipse mask
- Pen mask

Resolve-style Cropping in the Video inspector is a fourth, semantic entry
point into the same mask engine. The first crop edit creates one closed
rectangle mask with `purpose: 'crop'`, `mode: 'intersect'`, and a hidden
preview outline. Left/right/top/bottom rebuild its normalized rectangle;
softness maps to mask feather. The crop mask stays last in compositing order,
survives project save/load, and remains a normal render mask rather than a
separate clipping implementation.

Rectangle and ellipse masks can be drawn directly on the preview by dragging.
Pen mode adds points by clicking in the preview.
Drawing is not limited to the visible clip pixels; points can be placed in pasteboard space around the content.
Dragging while placing a pen point creates bezier handles.
When the pen is near an existing edge, the overlay previews the inserted point; clicking inserts a vertex at that exact curve position.
Clicking the first point closes the path once at least three vertices exist.

`MaskEditMode` includes:

- `none`
- `drawing`
- `editing`
- `drawingRect`
- `drawingEllipse`
- `drawingPen`

## Editing In Preview

The preview overlay is implemented in `src/components/preview/MaskOverlay.tsx`.

- Every visible mask renders its SVG outline over the preview.
- The SVG overlay is sized to the displayed canvas, not the full preview wrapper, so pointer coordinates stay aligned when the preview is letterboxed.
- Visible masks show vertex squares, selected-vertex highlights, bezier handle circles, and edge hit areas.
- Vertex hit areas sit above edge hit areas so corner grabs prefer the vertex over the adjacent edge.
- Selected bezier vertices always show their handles, including when the outline is hidden or a handle is currently zero-length.
- Mask geometry is edited in layer-local UV space and projected to the preview with the current layer transform.
- Whole-mask dragging moves the internal `position.x` and `position.y` offset for static masks. With Mask Path recording armed or existing path keyframes, it translates all vertices and commits a path keyframe instead.
- Whole-mask, vertex, bezier-handle, and edge drags use a transient evaluated-mask preview. The SVG overlay follows every animation frame, while project data, keyframes, cache invalidation, and undo history are committed only once when the pointer is released.
- Effects that consume clip masks, including Slit Scan protection, receive that same transient geometry during dragging, without modifying cached layers.
- Dragging an edge moves the two adjacent vertices together.
- Clicking an edge selects it. Clicking empty preview space clears vertex and edge selection.
- Holding Shift while dragging an edge snaps that edge horizontal or vertical, whichever is closer.
- Holding Ctrl/Cmd while dragging an edge aligns the adjacent edges to their neighboring vertices. Shift and Ctrl/Cmd can be combined for constrained linear edge movement.
- Clicking an edge with the pen tool inserts a new vertex.
- Dragging a vertex moves only that vertex, including on rectangle and ellipse masks.
- Holding Ctrl/Cmd while dragging a vertex performs a global shape adjustment around the mask center. Ellipses keep their smooth ellipse geometry, straight four-point rectangles preserve their rectangular geometry, and arbitrary paths scale as a whole.
- Holding Ctrl/Cmd+Shift constrains that global adjustment to the dominant X or Y axis.
- Dragging a selected vertex with multiple vertices selected moves the selected vertices together.
- Clicking a vertex selects it and keeps it selected until the selection changes.
- Arrow keys nudge selected vertices. Shift increases the step; Alt uses a fine step.
- `Tab` toggles preview Edit Mode. With the mask tab active, this enables only canvas zoom/pan for detailed mask work and does not move or scale layers.
- Shift-drag on a vertex scales both bezier handles while keeping the vertex fixed.
- Shift while placing a pen handle constrains the handle angle.
- Alt while placing a pen handle creates a one-sided handle.
- Double-clicking a vertex cycles its handle mode.
- Double-clicking inside the active mask reveals a gray dashed transform outline. Dragging one of its corner handles scales the complete Mask Path, including bezier handles; holding Shift preserves the current aspect ratio.
- `B` cycles selected vertices between corner, linked handles, and split handles.
- `Delete` removes selected vertices.
- `Escape` exits drawing or editing modes.
- `Enter` closes the active open path when it has at least three vertices.

The edge-drag constraints (Shift straight edge, Ctrl/Cmd align neighbours) are pure math in `src/components/preview/maskEdgeDragMath.ts` (`buildMaskEdgeDragUpdates`), and the handle-angle snap is the exported `constrainHandleDelta`, so the phone editor's pen buttons apply exactly the same rules.

The overlay uses normalized layer-local coordinates internally. Pointer input is unprojected through the current layer transform before updating vertices, handles, edges, or whole masks.

## Mask Properties

The properties panel exposes the following controls per mask:

- Name
- Outline color
- Copy and paste active mask
- Mask Path keyframe diamond
- Visibility toggle
- Mode dropdown
- Render enabled toggle
- Feather
- Feather offset (pixels, negative inward and positive outward)
- Feather balance (-100% inward to +100% outward, 0% centered)
- Edge Feather, shown when exactly one edge is selected
- Feather quality
- Inverted
- Selected vertex handle mode

`featherQuality` is stored as a 1-100 value in the UI and defaults to `50` for new masks.
Lower values use a lower-resolution CPU blur path for faster previews; higher values preserve more edge detail.
Feather is applied per mask before mask-mode compositing, so a later subtract mask can still cut into an earlier feathered add mask.
Feather offset moves the rendered contour without moving vertices. It is independent of softness: even a hard edge with Feather at zero can move inward or outward. Feather balance pans the half-opacity midpoint inside the existing feather ramp, keeping fully transparent and opaque endpoints fixed. One side becomes shorter and steeper while the other becomes longer and softer. Zero balance preserves the symmetric profile; negative values pan inward and positive values outward. Defaults are zero offset and zero balance, including for older projects. The red whole-mask guide follows the shifted contour and balance. Individual edge feather overrides remain attached to their authored edges.
Edge Feather is stored per ordered edge and is copied, pasted, saved, loaded, previewed, and exported with the mask.
Changing mask Feather shows a transient red SVG ramp across the transition band: strong red at its inner boundary, fading outward to transparent across the same band. The solid mask interior remains clear; the guide does not fade away on both sides of a bright center. Individual Edge Feather retains its edge-centered guide. The guide fades in over 50 ms, stays stable while the value keeps changing, fades out immediately when dragging ends, and otherwise fades out over 500 ms after 500 ms without another change.
Right-clicking a mask row, or clicking its color swatch, opens the outline color palette for that mask.
Mask opacity is intentionally not exposed in the mask panel. Layer opacity is handled by the normal transform controls.

## Mask Keyframes

The active mask exposes a dedicated `Mask Path` keyframe diamond for `mask.{maskId}.path`.
That path keyframe stores the whole mask shape at once: all vertices, bezier handles, handle modes, and the closed/open state.
This is the primary animation workflow for changing individual mask vertices over time.

Mask feather, feather offset, balance, per-edge feather, and feather quality use the normal numeric keyframe workflow. Offset and balance use `mask.{maskId}.featherOffset` and `mask.{maskId}.featherBalance` and are preserved in saved projects and export.
Per-edge feather keyframes use `mask.{maskId}.edge.{fromVertexId}->{toVertexId}.feather`; project save files remap the edge portion through vertex indexes so animated edge feather survives reloads.
The underlying `mask.{maskId}.position.x` and `mask.{maskId}.position.y` properties stay supported for automation paths, but they are not exposed in the Mask tab.
Copying a mask copies every `mask.{maskId}.*` keyframe. Pasting creates a new mask id and remaps all pasted mask keyframes to that id.
Deleting a mask removes every keyframe and recording flag for that mask id.

Editing a vertex, handle, edge, transform-outline bounds, or keyboard-nudging selected vertices records a new path keyframe when the path keyframe diamond is active or path keyframes already exist.
This matches the After Effects-style workflow where the mask path is one animatable property instead of one property per vertex.
Static mask changes are also picked up by the global undo history. Mask-only changes use a 1 second idle debounce so slider and drag updates do not flood the history stack.

Path interpolation can morph between different vertex counts.
When vertices exist on only one side of a keyframe segment, playback expands the topology through the surviving Bezier segments and tweens the temporary vertices into, or out of, the path. A one-vertex source collapses the temporary vertices to that anchor.
The open/closed state remains discrete and switches at the destination keyframe.

## Shortcuts

Mask shortcuts are registered through the central shortcut registry:

- `P`: Pen mask tool
- `R`: Rectangle mask tool
- `E`: Ellipse mask tool
- `Ctrl/Cmd+C`: Copy active mask
- `Ctrl/Cmd+V`: Paste copied mask to the selected clip
- `Enter`: Close active mask path
- `Alt+I`: Invert active mask
- `Alt+H`: Toggle active mask outline
- `B`: Toggle selected vertex handle mode
- `Ctrl/Cmd+A`: Select all vertices in the active mask
- `Delete`: Delete selected vertices
- Arrow keys: Nudge selected vertices
- `Tab`: Toggle preview Edit Mode; in mask editing this is canvas navigation only

## Rendering Path

The compositor reads a per-layer mask texture through `maskClipId`.
If a clip has enabled masks, `LayerBuilderService` sets the layer's mask lookup id.
Export layers set the same `maskClipId`, and `ExportMaskTextures` generates full-resolution mask textures for WebCodecs, FFmpeg, and single-frame export before each render pass.
`MaskTextureManager` falls back to a white texture when no mask texture exists.
The mask is sampled in layer-local `clampedUV`, which keeps the rendered mask attached to the layer through position, scale, rotation, and perspective transforms.
Layer-transform drags therefore reuse the existing clip-local mask texture: only the transient layer transform changes while dragging, and mask rasterization plus durable cache invalidation wait until the final transform commit.
Mask-edit drags use a reduced-resolution, reduced-feather-quality mask texture during interaction and restore the full-resolution texture after the final commit. This keeps the composited result live without rebuilding durable clip and keyframe state on every pointer move.
Preview and export evaluate mask keyframes before generating mask textures, so animated mask paths, animated mask offsets, and animated edge feather render through the same GPU mask path as static masks.
When a 2D clip is promoted into the shared 3D scene as a plane, `NativeSceneRenderer` passes the same mask texture into the plane shader and samples it in plane UV space, so the mask follows 3D rotation and perspective instead of becoming a screen-space overlay.
Per-mask opacity is ignored when generating the mask texture; layer opacity remains the opacity control.

Relevant files:

- `src/stores/timeline/maskSlice.ts`
- `src/components/panels/properties/MasksTab.tsx`
- `src/components/preview/MaskOverlay.tsx`
- `src/components/preview/useMaskVertexDrag.ts`
- `src/components/preview/useMaskBoundsResize.ts`
- `src/components/preview/useMaskDrag.ts`
- `src/components/preview/useMaskEdgeDrag.ts`
- `src/components/preview/useMaskShapeDraw.ts`
- `src/engine/texture/MaskTextureManager.ts`
- `src/engine/export/ExportMaskTextures.ts`
- `src/stores/timeline/keyframeSlice.ts`
- `src/services/compositionRender/layerEvaluation.ts`
- `src/utils/maskRenderer.ts`
- `src/hooks/engine/useEngineMaskTextureSync.ts`
- `src/engine/native3d/NativeSceneRenderer.ts`
- `src/engine/native3d/shaders/PlanePass.wgsl`

## Limitations

- Mask path interpolation across topology changes is a best-effort Bezier-segment morph; a one-vertex source collapses added vertices to its anchor.
- Mask mode is applied while generating the combined CPU mask texture.

