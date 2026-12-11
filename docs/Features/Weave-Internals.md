# Weave internals

For developers and agents. User docs: [Weave](./Weave.md), [Weave effect](./effects/weave.md), [Knots, knits and fabric](./Weave-Shapes.md), [Moving threads](./Weave-Motion.md), [Rope simulation](./Weave-Ropes.md), [Yarn, fibres and light](./Weave-Look.md), [Scan labels](./Weave-Scan-Labels.md), [Particle wake](./Weave-Particle-Wake.md) and [Weave presets](./Weave-Presets.md). Node contracts and the formulas of the curve generators: [Curve graphs: inside](./Node-Curve-Internals.md#curve-graphs-weave).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 250" role="img" aria-labelledby="weave-arch-title">
<title id="weave-arch-title">The Weave effect's operator graph is compiled per frame into a plain-data geometry program; the strand layer source carries it to the native 3D scene, which evaluates curves on the CPU or the GPU and draws them with the strand, label and wake passes</title>
<defs><marker id="weave-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="160" height="64" rx="6" />
<text x="90" y="46" text-anchor="middle">Weave effect</text>
<text x="90" y="68" text-anchor="middle" class="docs-diagram-muted">operator graph</text>
<rect class="docs-diagram-clip" x="200" y="20" width="170" height="64" rx="6" />
<text x="285" y="46" text-anchor="middle">compileGeometryGraph</text>
<text x="285" y="68" text-anchor="middle" class="docs-diagram-muted">per frame, plain data</text>
<rect class="docs-diagram-clip" x="400" y="20" width="160" height="64" rx="6" />
<text x="480" y="46" text-anchor="middle">strands layer</text>
<text x="480" y="68" text-anchor="middle" class="docs-diagram-muted">main or worker host</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="590" y="20" width="160" height="64" rx="6" />
<text x="670" y="46" text-anchor="middle">Native scene</text>
<text x="670" y="68" text-anchor="middle" class="docs-diagram-muted">raster or path traced</text>
<path d="M170 52 L198 52" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-arch-arrow)" />
<path d="M370 52 L398 52" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-arch-arrow)" />
<path d="M560 52 L588 52" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-arch-arrow)" />
<rect class="docs-diagram-lane" x="400" y="130" width="160" height="100" rx="6" />
<text x="480" y="156" text-anchor="middle">Curve evaluation</text>
<text x="480" y="180" text-anchor="middle" class="docs-diagram-muted">CPU reference</text>
<text x="480" y="200" text-anchor="middle" class="docs-diagram-muted">GPU field chains</text>
<text x="480" y="220" text-anchor="middle" class="docs-diagram-muted">cloth, rods</text>
<rect class="docs-diagram-lane" x="590" y="130" width="160" height="100" rx="6" />
<text x="670" y="156" text-anchor="middle">Passes</text>
<text x="670" y="180" text-anchor="middle" class="docs-diagram-muted">StrandPass, shadows</text>
<text x="670" y="200" text-anchor="middle" class="docs-diagram-muted">CurveLabelPass</text>
<text x="670" y="220" text-anchor="middle" class="docs-diagram-muted">CurveWakePass</text>
<path d="M670 84 L670 128" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-arch-arrow)" />
<path d="M590 180 L562 180" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-arch-arrow)" />
<rect class="docs-diagram-lane" x="10" y="130" width="360" height="100" rx="6" />
<text x="190" y="156" text-anchor="middle">Clip clock</text>
<text x="190" y="180" text-anchor="middle" class="docs-diagram-muted">weaveSimulationClock: source time</text>
<text x="190" y="200" text-anchor="middle" class="docs-diagram-muted">keyframes, parameter sources</text>
<text x="190" y="220" text-anchor="middle" class="docs-diagram-muted">rate travel of integrating rates</text>
<path d="M285 130 L285 86" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#weave-arch-arrow)" />
</svg>
<figcaption>From the effect's graph to the 3D scene. The program is plain data, so it crosses into the worker render host unchanged.</figcaption>
</figure>

Weave is a graph effect with domain `geometry`. `buildStrandsLayerSources` reads every enabled, attached Weave of a clip at clip-local time, applies parameter sources and keyframes, computes rate travel and calls `compileGeometryGraph`. The result is a geometry program: generator and modifier stages, compiled per-point field programs, the render settings of Strand Render, labels and wake. It travels as a `strands` layer source to the native scene on the main thread or in the worker render host. The renderer evaluates the curves on its own thread, caches them until the program changes and expands every segment into camera-facing ribbons in the vertex shader. A graph that cannot be lowered, or whose Strand Render is muted, contributes no layer.

Number and vector inputs of a modifier are fields: they lower through the shared pointwise table (`src/services/operators/fields/`) into one program per field, evaluated once per curve point on the CPU or compiled to WGSL. A Multiply or Sine node is therefore the same node in image and curve graphs.

## Key files

| File | Role |
|---|---|
| `src/effects/generate/weave/index.ts` | Effect definition, card parameters (`WEAVE_PARAMS`), presets, range notes |
| `src/services/operators/geometry/curveOperators.ts` | Registry of curve nodes; point and strand limits |
| `src/services/operators/geometry/weaveGraph.ts` | Woven Cloth recipe, `weaveRecipeForm`, Wave Strands example |
| `src/services/operators/geometry/qualleGraph.ts` | Qualle recipe |
| `src/services/operators/geometry/geometryProgram.ts` | Graph → geometry program compiler and its validation errors |
| `src/services/operators/geometry/geometryProgramValidation.ts` | Shape check of transported programs |
| `src/services/operators/geometry/geometryEvaluation.ts` | CPU reference evaluation |
| `src/services/operators/geometry/strandsLayerSource.ts` | Clip clock, layer sources, downstream effect stack |
| `src/services/operators/geometry/geometryRateTravel.ts` | Integrated travel of keyed rates |
| `src/services/operators/geometry/clothSolver.ts` | Cloth XPBD solver and checkpoints |
| `src/services/operators/geometry/rodSolver.ts`, `rodContacts.ts` | Rod XPBD solver, contacts |
| `src/services/operators/geometry/curveLabels.ts`, `curveWake.ts` | Scan label and wake nodes, strict readers |
| `src/services/operators/geometry/curveLabelAnchors.ts`, `curveLabelTextCues.ts`, `curveLabelIntro.ts` | Parsers of the scan label text fields |
| `src/services/operators/geometry/fiberMaterialOperators.ts` | Fiber Material node, preset edits |
| `src/engine/native3d/pathtrace/materials/ptMaterials.ts`, `ptChiangHair.ts` | Fibre presets and hair BSDF |
| `src/services/operators/geometry/weavePresets.ts` | Built-in Weave presets |
| `src/services/operators/effectGraphLimits.ts` | `GEOMETRY_FIELD_INSTRUCTION_LIMIT` |
| `src/engine/native3d/passes/StrandPass.ts` | Strand raster pass |
| `src/engine/native3d/passes/strandGpuChains.ts` | Which stages run on the GPU |
| `src/engine/native3d/passes/strandRaster/` | Analytic tile raster |
| `src/engine/native3d/rods/RodGpuSimulation.ts` | GPU rod solver |
| `src/engine/native3d/labels/` | Scan label pass, schedule, atlases |
| `src/engine/native3d/wake/` | Particle wake pass |
| `src/engine/native3d/sceneRenderer/rasterDepthOfField.ts` | Raster depth of field |
| `src/services/nodePreview/geometryPreviews.ts` | Curve previews on node cards |
| `src/components/panels/nodes/workspace/EffectPresetLibrary.tsx` | Effect presets sidebar with Weave presets |

## Contracts and invariants

### Graph ownership and forms

- The card's **Form** picks a recipe graph, Woven Cloth or Qualle (`weaveRecipeGraph`); the card controls are effect parameters those recipes bind. A new Weave stores no graph of its own. Saving, undo and loading pin it to the graph it renders, like every graph effect.
- A stored graph that equals the current recipe of a form (`weaveRecipeForm`: same nodes, values, bindings, cables and switched-off folders, compositions expanded) still follows Form. Layout, labels and folding do not count.
- A graph edited in the Nodes tab, or with a folder bypassed, is the Weave's own: Form leaves the card and only the controls it binds stay. A recipe saved by an earlier version keeps its look the same way.
- Rows of the inactive form fold into one closed section (`foldInactiveParamSections` for sections whose rows are all inactive through `activeWhen`), so a preset that switches Form can still set them.
- Reveal, Weave Speed and Irregularity keep their Value nodes under the same keys (`reveal_value`, …), so saved graphs, keyframes and node drivers keep working. A bound value missing from saved params renders the node's own value (`geometryParameterReader`).
- Weave Speed and Pulse Rate are integrating rates (`integratedAs`): while one has keyframes, its Clip Time × rate Multiply compiles to the distance travelled (`geometryRateTravel.ts`), so a keyed ramp eases instead of jumping.
- Exposed values of a graph are registered as numeric animatable properties with their saved labels, ranges and steps. Unexposing a value removes it from property discovery without touching other instances.
- Legacy graphs stored in effect parameters are cached per effect and stored revision, so switching between custom graphs never reuses another graph.

### Saved graphs

- No node or connection limit. One compiled field holds at most 640 instructions (`GEOMETRY_FIELD_INSTRUCTION_LIMIT`). Identical pure expressions within a field are shared, while animated parameters and clocks keep their own identity. A field over budget names the node, the input and the count.
- A graph with a missing required cable reopens as an editable draft: nodes and cables stay, the Nodes tab shows the connection error, and rendering resumes once the wiring is complete. Structurally invalid connections stay validation errors.
- Node readers reject out-of-range or malformed values with a message (`readCurveLabels`, `readCurveWake`) instead of clamping them silently.

### Time

- The clock is the source time of the host clip (`weaveSimulationClock`, shared with Flock's `createFlockClipTimeMap`): trims, splits, constant speed and reverse map through it. Clip speed keyframes are not followed.
- Cloth and rods step at 60 Hz with exact checkpoints every half second; every path to a frame gives the same state on one device. Both stop after ten minutes of source time (`CLOTH_STEP_LIMIT`, `ROD_STEP_LIMIT`) and hold.
- Keyframed Wind reaches the cloth solver as its whole course (a `SimulationTrack` from `GeometryParameterReader.track`), so one simulation serves every frame. Other keyed force values re-simulate from the clip start. Cloth reads force values from the force nodes; cables into their inputs are rejected.
- Thread Along, Knit Sphere, Closed Curve Flow and Motion Time are analytic in time and need no state. Motion Time integrates its envelope analytically, including Final Stillness, Minimum Speed and the direction turn; Loop Phase is normalized to exactly one turn.

### Simulation

- Cloth: XPBD on a regular grid, double precision, stretch, shear and bend links; Turn rotates the finished grid only. Grids saved before Turn read 0.
- Rods: XPBD with stretch and bend constraints solved colour by colour and contacts as one averaged Jacobi pass, candidates from a hashed grid, node speed capped at half a radius per substep. At most 16,384 rod nodes and 4,096 curves (`ROD_NODE_LIMIT`, `ROD_CURVE_LIMIT`); denser input is coarsened. A Rod Simulation must precede Surface Bind; animating its input restarts it.
- When only Yarn Profiles (and GPU-capable Set Position fields) follow a rod, the renderer runs it on the GPU in f32 (`RodGpuSimulation`) and writes the strand points itself. Previews and other chains use the CPU solver in double precision; both stay within about 2 % of a radius over seconds of simulation. Node previews simulate on the CPU only while reaching the playhead costs about a quarter second, otherwise they show *Rest curves*.
- Guided rods (Knit Cycle Guides) bound every substep by conservative displacement balls from the previous segment separation and run three contact projections. The guard covers disjoint, non-neighbouring centre lines during accepted substeps only, not the initial geometry, fibre thickness or downstream deformations.
- Knit Passage Study replays 508 baked frames over 33.8 seconds; its seam, return and frame interpolation are not certified collision-free.
- Time Scale and Time Offset change a rod's clock and keep its rest geometry and checkpoint identity.

### GPU curve fields

- Trailing Set Position, Yarn Profile, Closed Curve Flow and a final Curve Contact run on WebGPU, in graph order, after ordinary generators and after simulated rods. Generators and stages that change topology stay on the CPU.
- Animated constants reuse compute pipelines; animated input curves reuse buffers while point and strand topology stay the same. Positions, frames and radius stay GPU-resident; only extent and arc length per strand return to the CPU, for shadows and subdivision.
- Preview keeps the last complete geometry while the next is prepared (one preparation interval of latency). Export waits for the exact requested snapshot, also on backward seeks.
- Position-dependent strand colours or Fiber Material fields, unsupported operations and GPU preparation failures keep the CPU path; failures log a warning.
- Curve Contact on the GPU uses per-layer scratch buffers, a stable sorted capsule grid and four parallel sweeps per iteration; it can converge differently from the sequential CPU solver in crowded knots. Strength 0 removes the stage from the program. At most 16,384 points (`CONTACT_POINT_LIMIT`).
- Set Position and Yarn Profile after a Rod Simulation run in its GPU output pass as render deformations: collisions and friction stay in the original simulation space.
- Preview resolution reduces raster work, not authored points. At a fixed time, completed curve buffers are reused while the camera moves; unchanged Solid host textures are reused across previews.
- Closed Curve Flow in Curve Distance mode reuses GPU arc lengths and a packed-point snapshot; open input loops are reported through the same readback.

### Rendering

- Width is in world units and follows the layer scale; width 0 draws nothing. Visibility is decided per segment, so a thread ending inside a segment tapers instead of stretching.
- Shading: wrapped Lambert across wide fibres, Kajiya-Kay for thin ones, two shifted highlights after Marschner/Karis and forward scattering. Dual scattering tints light passing two fibres once, so bright yarn stays saturated in depth. The first Fiber Material maps onto the raster highlights (`packStrandLook`); the path tracer reads it as a hair BSDF.
- Self-shadow through deep opacity maps (1024², four layers) from the shadowing light. With a shadow-casting scene light, strands and lit meshes exchange shadows; one strand layer passes its shadow to meshes.
- Strand layers with a custom blend mode render separately against the shared scene depth and mix with the same blend functions as Flock and timeline layers; opacity applies once. Normal, opaque layers keep the direct path. Raster only.
- Effects after Weave (`strandPostProjectionEffects`: enabled, attached, not audio, not another Weave or Flocking) process the layer's projected image before it joins the scene, with its depth and opacity. Halo pixels outside the strands sit on the far plane. The worker scene path declines these stacks explicitly instead of dropping them.

| Antialiasing | How | Cost* |
|---|---|---|
| Hashed (default) | sub-pixel fibres keep one pixel with hashed coverage; distant yarn draws a hashed share of fibres | ~4 ms |
| 4x Coverage | alpha-to-coverage in a strand-only target seeded with scene depth; ~32 bytes per pixel | ~6 ms |
| Analytic | 16 × 16 tile compute raster, stable radix sort by depth, exact coverage front to back; falls back to 4x Coverage past buffer limits | ~35 ms |

*GPU time per frame for the earlier 24 × 16 default weave at 1080p on AMD RDNA3.

**Raster depth of field.** The Physical Camera's f-Stop and Focus Distance run in raster as a bounded pair of 37-tap separable HDR passes on the shared scene depth (thin-lens circle of confusion, at most 18 output pixels). f-Stop 0 adds no pass; Focus Distance 0 follows the camera target. Orthographic cameras and path traced output bypass it, and transparent surfaces inherit the depth below them. The Physical Camera section's bypass switch skips exposure, tone mapping, depth of field and shutter without changing the stored lens values.

### Scan labels and particle wake

- Both nodes sit before Strand Render and read final GPU curve positions; neither re-evaluates geometry nor reads points back. Bypass removes only their overlay.
- Scan label layout is a stateless function of source time, geometry and sampled camera poses: an occupancy field from projected points with a separable blur and prefix/suffix fill of the silhouette, stable ranks over the weighted free perimeter, six bounded separation rounds and optional depth relief up to 55 % of the camera distance. Locked cards are fixed obstacles. It is a soft preference, not a collision or temporal speed guarantee.
- Camera poses travel with render-worker packets and resolve in the owning nested composition. A static edit-view camera has no history to lag behind.
- One appearance schedule (`curveLabelSchedule.ts`) drives CPU text, GPU reveal and the exported `curveLabelCues` intro/outro events; locks, stacks, holds and final targets extend appearances inside it. Changing stack timing changes cue times, so pre-rendered cue audio must be regenerated. A lock that finds no long enough appearance is logged with the missing count.
- Intro and cue headlines are shaped once per phrase set into a bounded two-column software atlas (at most 1024 × 7168); playback only selects tiles. Atlas resources stay out of project data and retire after GPU submission.
- The wake keeps per-particle state per render target and layer. Repeated renders at one source time do not advance it; topology, count or seed changes, reverse playback and jumps over half a second reseed from the current shape. Advection takes up to eight short steps per render. Path traced scenes draw it as a raster overlay.

### AI agent

The in-app agent edits Weave graphs with the generic `getOperatorGraph` and `editOperatorGraph` tools, like every effect-owned graph: it can add the curve, field, simulation and render nodes, wire them and expose values. There is no Weave-specific toolset.

## Tests

Unit (`tests/unit/`): `weaveForms`, `weaveCard`, `weaveGeometryGraph`, `weavePatternYarn`, `weaveWeaveIn`, `weaveReveal`, `weaveFlyawaysGroups`, `weaveKnotsThreading`, `weaveKnit`, `weaveKnitSphere`, `weaveCloth`, `weaveRodSimulation`, `weaveRodForming`, `weaveRodClock`, `weaveCurveContacts`, `weaveCurveFlowDistance`, `weaveMotionTime`, `weaveMotionTurn`, `weaveCurveWake`, `weaveGpuChains`, `weaveParameterSources`, `weavePresets`, `weaveRecipeCache`, `weaveHostRestore`, `weaveStrandRendering`, `geometryRateTravel`, `curveFieldColumns`, `fiberMaterialNode`, `curlNoiseComposition`, `geometryFieldSharing`, `generateSavedAndKeyedRates`, `EffectPresetLibrary`, `jellyfishMotion`, `jellyfishSoftMotion`, `strandColors`, `strandLights`, `strandShadowLight`, `strandProjectedEffects`, `strandLayerImageEffects`, `strandIdMap`, and the scan label tests `curveScanLabels`, `curveScanSchedule`, `curveLabelExit`, `curveLabelFinalTarget`, `curveLabelGlitch`, `curveLabelHeadlineAtlas`, `curveLabelTypography`.

Browser checks on a real GPU (`tests/browser/`): `weave-coverage-gpu-check`, `weave-analytic-raster-gpu-check`, `weave-shadow-exchange-gpu-check` and `weave-surface-bind-gpu-check` compare the GPU paths with the CPU reference; `weave-point-fields-gpu-check` compares positions, radius, frames and bounds including animated input, topology changes, export preparation and the jellyfish preset; `weave-rod-check` renders knots tightening and falling, `weave-rod-gpu-check` compares the GPU rod solver with the CPU reference and checks determinism across scrubbing; `weave-look-check` renders the looks and knots, `weave-fiber-material-check` the materials, and `weave-perf-check` measures the default weave at 1080p.

## Debugging

- **Logs:** `Logger.enable('StrandPass,StrandFieldDeformer,StrandBufferCache,RodGpuSimulation,CurveScanLabels,CurveParticleWake')`. GPU fallbacks to the CPU and missing camera locks are reported there. The worker render host refuses effects after Weave with an explicit error (`src/services/render/workerGpuNativeSceneProjection.ts`).
- **Node previews:** curve ports show a CPU wireframe with curve and point counts; a compile error appears as the card preview's label.
- **`captureStrandMap`** (dev bridge, console and internal callers only; not in the provider catalog): on a paused, current main-thread preview frame it renders exact strand IDs into a separate attachment and returns a false-colour PNG plus exact `strand` and `u` values for up to 32 requested pixels or visible candidates, independent of lighting, Glow and compression. `mode: "tracking"` instead returns each scan card's source and target strand, GPU tracking position, acquisition readiness (0–1 for released acquisition, 2 for the final target), reveal and projected position. Limited to 4 megapixels; stale frames, worker-only scenes, playback or a composition or time change during capture return explicit errors. Normal playback carries no extra draw or readback.
- **Performance reference:** an animated frame of the default weave (earlier 24 × 16 sheet) costs about 6 ms of CPU for the strands; one second of cloth at 40 × 27 with 6 substeps about 70 ms. GPU rods cost about 2.4 ms per simulated step for a tightening reef knot and 3.5 to 4.3 ms for 16 to 256 falling threads (9,728 rod nodes); the CPU reference needs 1.7, 10.6 and 38 ms for the first three.
- **Export coverage:** opaque WebCodecs and HTMLVideo exports read thin yarn without attenuating it again by residual compositor alpha: [Fast and Precise export: inside](./Export-Decoding-Internals.md).
