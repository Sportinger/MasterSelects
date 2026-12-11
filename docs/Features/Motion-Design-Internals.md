# Motion Design internals

For developers and agents. User docs: [Motion Design](./Motion-Design.md), [The Motion tab](./Motion-Design-Options.md) and [Adjustment layers](./Motion-Design-Adjustment-Layers.md).

## Architecture

Motion Design is native timeline content, not an embedded external editor. A motion clip is a `TimelineClip` whose source type is `motion-shape`, `motion-null` or `motion-adjustment` and whose `motion` field holds a versioned, plain-JSON `MotionLayerDefinition` (`src/types/motionDesign.ts`): shape, appearance stack, replicator, modifiers, expressions and UI state. Clip and project serialization carry it unchanged. It is always on; no feature flag gates it.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 170" role="img" aria-label="Motion render flow: the motion definition and keyframes go through the property registry into the motion frame runtime, which feeds the motion renderer; its texture enters the compositor like any other layer. Adjustment layers skip the renderer and run their effects on the accumulated frame.">
<rect class="docs-diagram-clip" x="10" y="30" width="140" height="60" rx="6"/>
<text x="80" y="56" text-anchor="middle">motion definition</text>
<text x="80" y="76" text-anchor="middle">+ keyframes</text>
<rect class="docs-diagram-clip--alt" x="180" y="30" width="150" height="60" rx="6"/>
<text x="255" y="56" text-anchor="middle">MotionFrameRuntime</text>
<text x="255" y="76" text-anchor="middle">replicator · modifiers</text>
<rect class="docs-diagram-clip" x="360" y="30" width="150" height="60" rx="6"/>
<text x="435" y="56" text-anchor="middle">MotionRenderer</text>
<text x="435" y="76" text-anchor="middle">WGSL SDF → rgba8</text>
<rect class="docs-diagram-clip" x="540" y="30" width="210" height="60" rx="6"/>
<text x="645" y="56" text-anchor="middle">Compositor</text>
<text x="645" y="76" text-anchor="middle">preview · nested · export</text>
<path d="M150 60 H176 M330 60 H356 M510 60 H536" stroke="currentColor" stroke-width="1.5" fill="none"/>
<rect class="docs-diagram-clip" x="180" y="110" width="330" height="44" rx="6"/>
<text x="345" y="137" text-anchor="middle">adjustment layer: effects on the accumulated frame</text>
<path d="M510 132 H645 V94" stroke="currentColor" stroke-width="1.5" fill="none"/>
</svg>
<figcaption>Shape layers render their own texture; adjustment layers process the frame below them inside the compositor.</figcaption>
</figure>

- **Store.** `motionClipSlice.ts` creates rectangle, ellipse, polygon, star and path clips, null clips and adjustment clips, updates definitions and converts a solid into a motion rectangle (same clip id and timing).
- **Properties.** `src/services/properties/PropertyRegistry.ts` describes transform, effect, colour, mask, vector-animation and motion properties without owning Zustand state. Numeric motion properties are evaluated through the keyframe store via the registry before rendering. The Motion tab's Property Browser lists the registry per clip; pinned paths are stored on the clip (`motion.ui.pinnedProperties`), favourites and view preferences per user.
- **Renderer.** `src/engine/motion/MotionRenderer.ts` renders all five primitives into transparent `rgba8unorm` textures with WGSL signed-distance functions: analytic for rectangle, ellipse, polygon and star, a flattened polyline in a read-only storage buffer for paths. The texture is as big as the shape and its replicated bounds plus stroke padding (`getMotionRenderSize`). The appearance stack (at most 8 items, 8 stops per gradient) composes in one draw, bottom to top, with per-item opacity and the blend modes `normal`, `multiply`, `screen`, `add`, `overlay`, `difference`; other modes fall back to normal. One texture-fill slot is bound per layer.
- **Paths.** A path is a cubic-Bézier vertex list (at most 128 authoring vertices, flattened to at most 512 polyline points with arc lengths), open or closed. Trim (`shape.path.trim.start/end/offset`, normalized 0–1) and dash (`shape.path.dash.length/gap/offset`, pixels) are animatable; vertex lists are set at creation or in the numeric editor and are not keyframeable. Trim and dash affect strokes only; open paths render no fill.
- **Replicator.** Grid, Linear and Radial layouts render through cached instance buffers. The runtime maximum is 100,000 instances; a layer can persist a lower `userLimit`. Random, Noise, Oscillator and radial Field modifiers are seeded and deterministic and may reference a rectangle or ellipse falloff shape. The inspector lists only Rectangle and Ellipse shape clips as falloff shapes, shows "… Falloff works with Rectangle and Ellipse shapes only; the copies would disappear." for a falloff stored on another shape, and `editMotionModifier set-falloff` refuses such a shape with the same reason (`falloffShapes.ts`). Expressions (`src/services/motionDesign/expressions/`) parse a small grammar (numbers, `time`, `index`, `count`, `+ - * / %`, `sin`, `cos`, `random(seed, index)`) without executing code and take precedence over keyframes (`expression-over-keyframe`).
- **Texture fills** freeze an image or one video frame; replicated tiles reuse decoded source frames by reuse key.
- **Templates and presets.** `appearancePresets.ts` serializes media-free appearance presets and remaps appearance and stop ids on apply; presets reject texture fills (`localStorage['masterselects.motionAppearancePresets']`). Templates (`templates/`, `localStorage['masterselects.motionTemplates']`) are categorized, applied with dependency validation and exclude expressions.
- **Nulls.** Creating a null, Pick Whip parenting and the atomic create-null-and-parent operation preserve 2D child world transforms. A rotated null turns its children rigidly in composition pixels and in the compositor's direction (positive `rotation.z` is counter-clockwise on screen). Structure evaluations carry the owning `compositionSize` (`{ width, height }`, optional, square when omitted, rejected as `MD6_PARENT_EVALUATION_INVALID` when malformed); the timeline adapter, preview transform drags and the viewport null handle always pass it. Motion groups are not supported.
- **Motion paths in the preview.** Selected editable 2D clips get a viewport overlay with paired X/Y nodes, frame-rate onion positions and focusable spatial Bézier handles. Edits write the existing scalar X/Y keyframes in one transaction and undo step; no separate spatial data exists. Eligibility is checked before any geometry is built: disabled paths, camera and 3D clips, playback and other ineligible modes use an empty input, so a dense solved camera never samples an invisible path. Pure edit operations: `src/components/preview/motionPathEditOperations.ts`.
- **Layer builders.** `LayerBuilderService`, `NestedCompRenderer`, `RenderDispatcher` and `ExportLayerBuilder` pass motion layers through the same compositor path as image, text and video textures.

### Effects on adjustment layers

An adjustment layer has no pixels of its own: its effects process the composite of the layers below it (the accumulated frame), and the result replaces that frame by the layer's coverage (opacity and masks) with its blend mode, instead of being composited over it (`composite.wgsl`, adjustment replace mix). Pixels an effect leaves transparent therefore stay transparent, as on a clip. Preview, nested compositions, target previews and export render it through the same generic effect chain as a clip (`Compositor.ts`).

`adjustmentEffectClassification.ts` sorts every registry effect into one of three behaviours:

| Behaviour | Examples | On an adjustment layer |
|---|---|---|
| Accumulated frame | colour, blur, distort, stylize, generators, Chroma Key | works as on a clip |
| Previous-output feedback | Acuarela, Rom1, Voxel Relief, ASCII Ghost | works; history is the layer's own output |
| Unavailable | source history, tracked source, scene-only, source artifact | not offered; bypassed with its reason |

Unavailable is decided by rule: an effect with a `sourceTimeOwner` (Slit Scan, Time Stack), with `landmarkPoints` or a tracked source (Face Cables, Subject Highlight, Tracked Scene, HUD Tracker, CCTV, Rain Reveal, Stardust, Hand Particles, Motion Trails), scene-only effects (Flocking, Weave, Splat Exploration, 3D Morph, Projector) and source artifacts (AI Edge Fill), plus audio and unknown effects.

Admission is per effect (`adjustmentEffectRenderAdmission.ts`, shared by the layer builders, the inspector and the tools): one effect that cannot run, or carries malformed data, is bypassed on its own and the rest of the layer renders, in preview and export alike. The reason appears on the effect card ("Skipped on this adjustment layer, the rest renders: …", `MotionAdjustmentEffectNotice.tsx`, also in the phone Effects sheet), in the Adjustment tab status ("Effects bypassed"), in the `MotionAdjustmentLayerBuilder` log (once per layer and effect; a replaced value once per parameter) and in tool results. The compositor repeats the check for layers that reach it by other paths and bypasses such an effect with a `Compositor` warning instead of skipping the layer.

Parameters are checked by type against each effect's definitions: numbers finite, booleans, selects, colours and text of their type; parameters the definition does not list (exposed graph values, runtime travel values) pass as plain values. Numbers are not clamped by the admission: the effect clamps to its own `renderMin`/`renderMax` as on a clip, and the card and tool results name what renders (`paramRangeNotes`). On the render path a value of the wrong type renders with its default and is named; on the tool and contract paths it is rejected. Text values may be long (a Stick Figure choreography, Guided Perspective guides): the contract budget is 1 MiB per string value and 16 MiB of strings per contract, while keys keep their 4 KB limit (`contractLimits.ts`). The original five effects (Brightness, Contrast, Saturation, Invert, Gaussian Blur, and the retired `blur`) keep their frozen parameter policy, so saved projects load as before; a value outside that policy renders as set instead of dropping the effect.

### Layer properties of adjustment layers

An adjustment layer renders its effects (graphs and recipes included), its colour correction, its masks, its opacity and one of five blend modes (Normal, Multiply, Screen, Overlay, Add). The colour correction grades the composite below in the layer's stack position, as a clip grades its own picture; the grade never writes into the view it reads. The clip node graph (`clip.nodeGraph`) is presentation and driver data: group layout, previews, canvas placements, parameter sources and keyframe nodes render as on a clip, and switching an effect off (which writes node-graph layout) does not stop the layer.

What an adjustment layer cannot render is skipped property by property (`adjustmentLayerRenderAdmission.ts`, shared by the preview, nested-composition, target-preview and export layer builders, the inspector, the phone sheets, the export notes and the tools):

| Property | Renders as |
|---|---|
| Position, scale or rotation | identity: full frame |
| Opacity outside 0–1 or NaN | clamped (100 % for NaN) |
| Blend mode outside the five | Normal |
| 3D, `sourceRect`, `transitionRender` | flat, ignored, ignored |
| 3D scene or AI nodes in the graph | ignored |

Each skipped property is named in the Adjustment tab status ("Properties skipped"), above the effect cards, in the phone Effects sheet, in the export notes of the phone and desktop export (`Adjustment layer "<name>" exports without …; select it to see why.`, `adjustmentLayerExportNotes.ts`), once per layer and property in the `MotionAdjustmentLayerBuilder` log, and in tool results: `getClipDetails` reports `adjustmentRender` (`skippedProperties`, `bypassedEffects`); `addEffect` and `editMotionAdjustment` add a warning per skipped property. `editMotionAdjustment` also edits layers that carry a colour correction or node-graph data. Only a broken layer definition stops the layer: the preview leaves it out, the tab says "Render blocked", and the export stops with `Adjustment layer "<name>" cannot render: <reason>`.

**Worker render host.** The opt-in worker render host modes (`worker-presenting`, `worker-only`, `worker-gpu-only`) draw only the original five effects with their 4×5 colour matrix and separable blur (`WORKER_GPU_ADJUSTMENT_EFFECT_TYPES`) and no colour correction. Any other effect or a graded layer throws `WorkerGpuAdjustmentFallbackError`: worker export frames go to the main compositor and `WorkerExportHost` logs the reason once; strict worker-only frames fail with it, and the Adjustment tab says so while such a mode is selected. These modes are chosen only through the render-host dev mode (`RENDER_HOST_DEV_MODE_STORAGE_KEY` in `src/services/render/renderHostPort.ts`, stored in `localStorage`, unset by default); the default render path never uses the worker executor.

## Key files

| File | Role |
|---|---|
| `src/types/motionDesign.ts` | definition types and defaults |
| `src/stores/timeline/motionClipSlice.ts` | create, update, convert |
| `src/services/properties/PropertyRegistry.ts` | animatable property descriptors |
| `src/engine/motion/MotionRenderer.ts` | GPU shape renderer |
| `src/engine/motion/MotionFrameRuntime.ts` | per-frame replicator, modifiers, expressions |
| `src/engine/motion/shaders/motionShapes.wgsl` | SDFs and appearance stack |
| `src/services/motionDesign/` | presets, templates, expressions, modifiers, adjustment admission |
| `src/services/layerBuilder/layerBuilderMotionAdjustment.ts` | adjustment layer building |
| `src/components/panels/properties/MotionShapeTab.tsx` | Motion tab |
| `src/components/panels/properties/MotionAdjustmentTab.tsx` | Adjustment tab |
| `src/components/preview/MotionPathOverlay.tsx` | motion path overlay |
| `src/services/aiTools/definitions/motionDesign.ts` | AI tool schemas |

## Contracts and invariants

- Motion definitions are plain JSON with a version; no runtime handles live in them.
- Appearance and gradient-stop ids are stable across reorders; presets remap them on apply.
- Expression values win over keyframes; a non-finite result uses the binding's `fallback`.
- `addKeyframe` accepts a single entry or one prevalidated atomic sequence and returns the stable keyframe ids, canonical and stored values and resolved clip-local times.
- The AI surface has 18 tools: `getMotionCapabilities` (capability version 2), `getMotionDesign`, `createMotionShapeClip`, `updateMotionProperties`, `updateMotionAppearances`, the preset and template tools, `setMotionParent`, `createMotionNull`, `createMotionNullAndParent`, `editMotionAdjustment`, `editMotionModifier`, `setMotionExpression` and `configureMotionReplicator`.
- `editMotionAdjustment` and the generic `addEffect`/`updateEffect` accept every admitted effect; new effects store their defaults and recipe graphs as `addClipEffect` does. Unavailable effects fail with `MD7_ADJUSTMENT_UNSUPPORTED_EFFECT` and the reason; an unknown parameter name fails with `MD7_ADJUSTMENT_INVALID_EFFECT` and the valid names, and results carry `warnings` with the same parameter notes as `updateEffect`. An already present bypassed effect does not block the tool, so an agent can still move, trim or reconfigure the layer; the receipt's `before`/`after` list them under `bypassedEffects`. The frozen v1 stack contract still refuses layers that are 3D, cropped, in a transition or parented (`MD7_ADJUSTMENT_UNSUPPORTED_STATE`).
- `getStats` reports motion clip and instance counts plus renderer cache, buffer-upload and CPU encoding telemetry.

## Tests

- `tests/unit/motionDesignRendering.test.ts`, `tests/unit/motionFrameRuntimeIntegration.test.ts` – renderer and frame runtime.
- `tests/unit/MotionShapeTab.test.tsx`, `tests/unit/MotionPropertyBrowserWaveB.test.tsx` – Motion tab.
- `tests/unit/motionAppearancePresets*.test.ts`, `tests/unit/motionExpressionsMd8.test.ts` – presets and expressions.
- `tests/unit/motionAdjustmentEffectAdmission.test.ts`, `tests/unit/motionAdjustmentLayerAdmission.test.ts`, `tests/unit/MotionAdjustmentTab.test.tsx` – adjustment admission and status.
- `tests/unit/motionAdjustmentWorkerGpuPlanMd7.test.ts` – worker fallback.
- `tests/playwright/effects/adjustment-all-effects.spec.ts` – every registry effect on an adjustment layer in the real preview: each admitted effect is added through the picker, bypassed and restored once, must change the picture and match the same effect on the clip; unavailable ones must be missing from the picker, refused by the tool and, when injected, bypassed alone with a card notice and a log line. Export cases render Hue Shift, Mirror, Pixelate, Pixel Sort Bands after a bypass toggle and a Color tab grade.
- `tests/playwright/mobile/m2-adjustment-graph-export.spec.ts` – the phone path for every graph and texture effect (Pixel Sort Bands, Block Dissolve, Block Silhouette, Data HUD, Block Cloud, Flow Mosh) through the Effects sheet and the export sheet; frames before the layer match the source, frames under it differ.

## Debugging

- `Logger.enable('MotionAdjustmentLayerBuilder,Compositor')` shows bypassed effects and skipped properties, once per layer.
- `getClipDetails` on an adjustment clip returns `adjustmentRender` with `skippedProperties` and `bypassedEffects`.
- `getStats` shows motion instance counts and renderer cache use; a replicator near its instance limit shows there first.
