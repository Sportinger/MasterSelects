# Color grading internals

For developers and agents. User docs: [Color Correction](./Color-Correction.md), [Primaries, exposure and curves](./Color-Controls.md), [Nodes, versions and windows](./Color-Nodes.md) and [The Color workspace](./Color-Workspace.md).

## Architecture

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 220" role="img" aria-labelledby="color-internals-flow-title">
<title id="color-internals-flow-title">The clip's ColorCorrectionState is edited by the Color tab, the Color card, the Color Nodes graph and the AI tools. Layer building interpolates keyframes and parameter sources and compiles a RuntimeColorGrade, which the compositor applies through the ColorPipeline at the grade's place among the layer's effects.</title>
<rect class="docs-diagram-clip--alt" x="10" y="20" width="190" height="80" rx="4" />
<text x="22" y="46">Color tab, Color card,</text>
<text x="22" y="68">Color Nodes, AI tools</text>
<text class="docs-diagram-muted" x="22" y="90">edit</text>
<rect class="docs-diagram-clip" x="230" y="20" width="180" height="80" rx="4" />
<text x="242" y="46">clip.colorCorrection</text>
<text x="242" y="68">versions, nodes</text>
<text class="docs-diagram-muted" x="242" y="90">saved with the project</text>
<rect class="docs-diagram-clip" x="440" y="20" width="190" height="80" rx="4" />
<text x="452" y="46">keyframes + sources</text>
<text x="452" y="68">compile grade</text>
<text class="docs-diagram-muted" x="452" y="90">layer building</text>
<rect class="docs-diagram-clip" x="230" y="130" width="180" height="70" rx="4" />
<text x="242" y="158">RuntimeColorGrade</text>
<text class="docs-diagram-muted" x="242" y="182">on the render layer</text>
<rect class="docs-diagram-clip--alt" x="440" y="130" width="190" height="70" rx="4" />
<text x="452" y="158">ColorPipeline (WGSL)</text>
<text class="docs-diagram-muted" x="452" y="182">preview, nested, export</text>
<defs><marker id="color-internals-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor" /></marker></defs>
<path class="docs-diagram-playhead" d="M200 60 L228 60" marker-end="url(#color-internals-arrow)" />
<path class="docs-diagram-playhead" d="M410 60 L438 60" marker-end="url(#color-internals-arrow)" />
<path class="docs-diagram-playhead" d="M535 100 L535 115 L320 115 L320 128" fill="none" marker-end="url(#color-internals-arrow)" />
<path class="docs-diagram-playhead" d="M410 165 L438 165" marker-end="url(#color-internals-arrow)" />
</svg>
<figcaption>One saved grade per clip; everything else is a view of it or derived from it.</figcaption>
</figure>

- **State.** `TimelineClip.colorCorrection` (`ColorCorrectionState`, `src/types/colorCorrection.ts`) holds `version: 1`, `enabled`, `activeVersionId`, `versions` and `ui`. A version has nodes, typed-port edges and an output node id. `ui` keeps List/Nodes mode, the selected node, the display mode and the workspace viewport. The grade is not a registry effect: it never appears in `clip.effects`, and its place among the effects is `colorCorrection.stackIndex`.
- **Node types.** `primary` and `wheels` are grade nodes; both execute the same parameter set (`RUNTIME_COLOR_PARAM_DEFS`: primary, wheel and window parameters, plus the curves), the type only picks the Color workspace tool. `input` and `output` are fixed anchors. `source`, `alpha-output`, `parallel-mixer`, `layer-mixer`, `key-mixer`, `splitter` and `combiner` are structural: they can be placed and wired and pass the picture through.
- **Views.** The Properties Color tab (`ColorTab.tsx`) and the Color Controls panel mount `ColorToolDock`, which renders `ColorEditor` with `surface="controls"` (Primaries and Exposure) or `ColorCurvesPanel`. The Color Nodes panel renders `ColorEditor` with `surface="nodes"`, which draws `ColorNodeCanvas` on the shared `NodeGraphCanvas`. The Effects tab shows the grade as `ColorGraphEffectEntry` with `ColorNodeParameterControls` (one `ParameterSourceNumberRow` per stored parameter). `buildClipNodeGraphDocument(...)` exposes the active version as the Color view of the clip's `NodeGraphDocument`; the colour state stays authoritative and the document is a typed projection, not a second copy.
- **Compilation.** `getOrderedRuntimeNodes(...)` walks the image edges back from Output (key edges are skipped). Where a node has several image inputs, the inputs are visited in canvas order (y, then x, then id), so parallel branches are flattened into one serial chain. `compileRuntimeColorGrade(...)` then drops disabled and neutral nodes and stops after `MAX_RUNTIME_PRIMARY_NODES` (8). A missing anchor or a cycle falls back to saved node order. Diagnostics are collected on the runtime grade.
- **Evaluation.** Normal and nested layer builders and the export layer builder share `evaluateParameterSourceColorGrade(...)` and `getInterpolatedColorCorrection(...)`: keyframes are sampled first, then parameter sources, then the grade is compiled. Driven values are never overwritten by a second keyframe pass.
- **Rendering.** `src/engine/color/ColorPipeline.ts` is one inline WGSL shader. Per node, in this order: black/white point (which clamps to 0–1), lift and offset, exposure, shadows/highlights, gamma, gain, contrast around pivot, saturation, vibrance, hue, temperature/tint, the Y curve on all channels, then the R, G and B curves (sampled tables). The node's result is mixed with its input by the window weight. The final output is clamped to 0–1 and the pass renders to `rgba8unorm`. `Compositor.ts` splits a layer's effects at `stackIndex`, copies the source to an effect temp texture when needed, runs `applyGrade(...)` and then the effects after it. The worker compositor builds its own `ColorPipeline` in `workerGpuVideoFrameResources.ts`. An adjustment layer grades the composite below it.
- **Shadows and Highlights** reshape luma and rescale RGB by the luma ratio, so hue and saturation are kept. The GPU shader, the worker software path and the grade thumbnails share `src/engine/color/shadowHighlightTone.ts`; windows share `src/types/colorWindow.ts` the same way.
- **Camera and label grades.** A clip with `colorGradeMode: 'remote'` follows the grade owned by its media file (`colorGradeOwnership.ts`, `services/colorGrades/remoteColorGrade*.ts`, `cameraColorGrade.ts`). Each clip keeps its own active version and its own clip-scoped nodes (`node.scope === 'clip'`), spliced in after the shared chain by `colorGraphChain.ts`. Adjustment layers of one label colour on one track share their grade (`countLabelGroupPeers`).

## Key files

| Area | Files |
|---|---|
| State and compilation | `src/types/colorCorrection.ts`, `colorCurves.ts`, `colorWindow.ts`, `colorGraphChain.ts`, `colorGradeOwnership.ts` |
| Store | `src/stores/timeline/colorCorrectionSlice.ts`, `clipboardSlice.ts` (Copy/Paste Color) |
| Controls | `src/components/panels/color/`, `src/components/panels/properties/ColorTab.tsx`, `ColorGraphEffectEntry.tsx` |
| Workspace | `src/components/panels/color-workspace/`, `src/components/panels/scopes/` |
| Preview overlays | `src/components/preview/colorWindowOverlay/`, `colorReference/` |
| Camera grade, reference | `src/services/colorGrades/` |
| GPU | `src/engine/color/ColorPipeline.ts`, `shadowHighlightTone.ts`, `src/engine/render/Compositor.ts` |
| Graph projection | `src/services/nodeGraph/clipGraphDocument.ts`, `colorNodeActions.ts` |

## Contracts and invariants

- **One source of truth.** Every surface edits `clip.colorCorrection` through the timeline store; none keeps its own copy. Mutations replace the clip and invalidate the layer cache.
- **Undo.** Every colour edit is one undo step: a wheel or slider drag, a reset, a curve-point drag, add or reset, and each graph action (`colorEditGesture.ts`, `runColorEditGesture`). A keyframe diamond that keys several properties at once (a wheel keys four) is one step too. A gesture still open when the editor unmounts is committed.
- **Keyframes.** Colour parameters use the paths `color.{versionId}.{nodeId}.{paramName}` (`ColorProperty` in `AnimatableProperty`). Window keyframes live on the clip, so an animated window stays per clip even in a shared camera grade.
- **Opening is not an edit.** `usePreparedColorGrade(...)` gives a clip without a grade the neutral one when a colour panel opens. That is no undo step, keeps Redo and works while the project takes no writes.
- **Read-only projects.** The Color card follows repository write availability: removing, bypassing, reordering, editing and toggling nodes are disabled while the project is read-only, activating, out of recovery capacity or without its storage worker. Expanding the card and opening the graph stay available.
- **Display scales.** The Primaries surface shows Resolve-style numbers (`ResolveWheelColorControls.tsx`, `ResolveParameterControl.tsx`): Temp, Tint, Color Boost, Shadows and Highlights ×100, Saturation ×50, Hue `value / 3.6 + 50`, Offset `25 + 100 × value` within ±0.25, Gamma `(value − 1) × 1.27` up to √3.2. The stored values, the Effects card and the AI tools use the raw scale.
- **Persistence.** `ProjectClip.colorCorrection` is cloned on save and load (`projectSave.ts`, `load/loadTimelineHydration.ts`); remote-grade ownership and each clip's preserved local grade serialize with it. The colour reference still is runtime only.
- **Placeholders.** RGB Mixer, Motion Effects, Color Slice, Color Warper, Qualifier, Power Windows, Tracker, Blur, Node Key and Sizing in the tool row, Mid/Detail and Lum Mix on the Primaries surface, and LUTs and Export in the workspace bar are rendered disabled ("adapter pending" / "coming soon"); on the phone the tool-row placeholders are left out.
- **Superwhites** (`ColorDataLevelsToggle.tsx`) sets `MediaFile.dataLevels = 'full'` for files whose `videoCodecId` is MXF AVC-Intra, AVC Long GOP, DNxHD or MPEG-2 (`supportsDataLevelsOverride` in `mediaDataLevels.ts`). Those codec ids come only from the browser MXF reader, which `flags.mxfBrowserDecode` (`src/engine/featureFlags.ts`, `import.meta.env.DEV`) enables in development builds only; on masterselects.com the row never shows. See [MXF Browser Decode](./MXF-Browser-Decode.md#data-levels-superwhites).

## Tests

```bash
npx vitest run tests/unit/colorPipelineShader.test.ts tests/unit/colorWheelMath.test.ts \
  tests/unit/colorCurves.test.ts tests/unit/colorGraphChain.test.ts tests/unit/colorNodeScope.test.ts \
  tests/unit/cameraColorGrade.test.ts tests/unit/remoteColorGrades.test.ts \
  tests/unit/colorWindowOverlay.test.ts tests/unit/colorReferenceOverlay.test.tsx \
  tests/unit/ColorTab.test.tsx tests/unit/resolvePropertiesColorTab.test.tsx tests/unit/ColorNodeCanvas.test.tsx \
  tests/unit/ColorGraphWriteAvailability.test.tsx tests/unit/colorPanelPreparesGrade.test.tsx \
  tests/unit/ColorScopesPanel.test.tsx tests/unit/colorDockPanels.test.tsx
```

## Debugging

- The compiled grade of a layer carries `diagnostics` (missing anchors, cycles, flattened branches, the eight-node limit) and a `graphHash`; inspect the render layer's `colorCorrection` in the console.
- Scopes analyse the final rendered texture through `src/components/panels/scopes/useScopeAnalysis.ts`: about 15 fps for the general scopes, 10 fps for the Parade, and an unchanged paused frame is not analysed again. On Linux/Mesa the scope canvas is presented through the software canvas path, like the preview ([Linux Mesa GPU](./Linux-Mesa-GPU.md)).
- `ColorPipeline` keeps uniform buffers per layer key and writes them with `queue.writeBuffer(...)`; bind groups are created per `applyGrade(...)` call.
