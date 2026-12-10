[Back to Nodes](./Node-Workspace.md)

# Node Catalog

For developers and agents. User docs: [Nodes](./Node-Workspace.md), [Adding nodes](./Node-Adding.md) and [Controls that drive settings](./Node-Parameter-Sources.md).

The node catalog is a live inventory of every building block a graph can hold: operators, node groups, effects, Flock nodes, controls, audio effects, Color nodes and the fixed clip stages. It reads the registries at runtime and copies nothing, so a definition exists in exactly one place. The **Catalog** view of the Nodes inspector and the agent tools read it; the Add menus read the same registries and texts directly, filtered by what the owning graph can add.

More: [node tools for agents](./Node-Agent-Tools.md) · [curve graphs (Weave)](./Node-Curve-Internals.md) · [bundled node groups](./Node-Groups.md) · [image graph compiler](./Operator-Graph-Compiler.md)

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 300" role="img" aria-labelledby="nc-diagram-title">
<title id="nc-diagram-title">The registries feed listNodeCatalog, which feeds the Catalog view and getAgentNodeCatalog, which adds controls, audio effects, Color nodes and clip stages for the agent tools</title>
<defs><marker id="nc-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-lane" x="10" y="10" width="200" height="280" rx="6"/>
<text x="24" y="34">Registries</text>
<rect class="docs-diagram-clip" x="24" y="48" width="172" height="40" rx="4"/>
<text x="34" y="73">EFFECT_OPERATORS</text>
<rect class="docs-diagram-clip" x="24" y="100" width="172" height="40" rx="4"/>
<text x="34" y="125">Flock operators</text>
<rect class="docs-diagram-clip" x="24" y="152" width="172" height="40" rx="4"/>
<text x="34" y="177">EFFECT_REGISTRY</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="24" y="230" width="172" height="44" rx="4"/>
<text x="34" y="250">catalogText</text>
<text x="34" y="267" class="docs-diagram-muted">names, synonyms</text>
<rect class="docs-diagram-clip" x="270" y="96" width="170" height="48" rx="4"/>
<text x="282" y="125">listNodeCatalog</text>
<rect class="docs-diagram-clip" x="500" y="30" width="200" height="48" rx="4"/>
<text x="512" y="59">Catalog view</text>
<rect class="docs-diagram-clip" x="500" y="150" width="200" height="48" rx="4"/>
<text x="512" y="179">getAgentNodeCatalog</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="270" y="214" width="170" height="64" rx="4"/>
<text x="282" y="236">+ controls, audio</text>
<text x="282" y="254">effects, Color</text>
<text x="282" y="272">nodes, clip stages</text>
<rect class="docs-diagram-clip" x="500" y="232" width="200" height="48" rx="4"/>
<text x="512" y="261">agent catalog tools</text>
<path d="M196 68 L268 112" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
<path d="M196 120 L268 120" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
<path d="M196 172 L268 128" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
<path d="M196 252 L330 146" stroke="currentColor" fill="none" stroke-dasharray="4 3" marker-end="url(#nc-arrow)"/>
<path d="M440 110 L498 60" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
<path d="M440 130 L498 170" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
<path d="M440 240 L498 186" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
<path d="M600 198 L600 230" stroke="currentColor" fill="none" marker-end="url(#nc-arrow)"/>
</svg>
<figcaption>One inventory, read at runtime: the registries on the left are the only place a node is defined.</figcaption>
</figure>

`listNodeCatalog()` turns every registered definition into a `NodeCatalogEntry`: label and description, menu category, the graphs that offer it (`domains`, joined as `context`), visibility, ports with their signal contracts and formats, parameters with default, range, step, unit and format, and the compiler facts family, variant, backend, fusion, state, invalidation and consumers. Three sources feed it:

| Registry | What it holds |
|---|---|
| `EFFECT_OPERATORS` | Every shared operator: image, scene, surface, source-artifact, voxel, scalar-field, audio, analog-signal, Voronoi, particle and curve operators, the node groups (compositions), Wind and the Face Cables stages |
| `listFlockOperators()` | Flock's typed compiler nodes; `sharedOperator` names a shared implementation |
| `EFFECT_REGISTRY` | The clip effects, as `effect:<id>` entries with one image input and output |

`getAgentNodeCatalog()` adds what is not an operator: the parameter controls (`control:<id>`, from `CONTROL_OPERATORS`), audio effects (`audio:<id>`), the Color Grade nodes (`color:<type>`) and the field-backed clip stages Source, Transform, Mask, Color Grade, Output, AI and Keyframes (`builtin:<id>`). It never exposes shaders, runtime functions or composition bodies. The agent tools that read it are described in [Node tools for agents](./Node-Agent-Tools.md).

The **Catalog** view (`NodeCatalog.tsx`) searches name, ID, description, category, synonyms and port formats; all search terms must match. Its graph filter offers Image, 3D, Curves, Splat, Audio, Flock and Clip effects. **Technical details** (saved as the `nodeAdvancedCatalog` setting) adds family, execution, state and consumers to each entry. Nodes are added from the Add menus or the inspector, not from the catalog.

## Key files

| File | Role |
|---|---|
| `src/services/operators/operatorCatalog.ts` | `listNodeCatalog`, domain attribution |
| `src/services/operators/operatorRegistry.ts` | `EFFECT_OPERATORS`, `getEffectOperator` |
| `src/services/operators/imageOperators.ts`, `audioOperators.ts` | `IMAGE_OPERATORS`, `AUDIO_OPERATORS` |
| `src/services/operators/sceneOperators.ts`, `sceneGraph.ts` | `SCENE_OPERATORS`, `compileSceneGraph` |
| `src/services/operators/surfaceOperators.ts`, `voxelOperators.ts`, `scalarField.ts` | Surface, voxel and scalar-field operators |
| `src/services/operators/operatorTaxonomy.ts` | Categories, visibility, families in menus |
| `src/services/nodeGraph/catalogText.ts` | Descriptions and search synonyms by catalog ID |
| `src/services/operators/portContracts.ts` | Signal contracts and format labels |
| `src/services/operators/operatorAdaptiveVariants.ts` | Adaptive math and vector families |
| `src/services/operators/operatorCompositionRegistry.ts` | Registered node groups |
| `src/services/operators/extractImageComposition.ts` | Recipe extraction, `legacyInputs` |
| `src/services/operators/effectGraphOwner.ts` | `addableEffectOperators` per graph owner |
| `src/services/nodeGraph/agentNodeCatalog.ts` | The agent's view of the catalog |
| `src/components/panels/nodes/workspace/NodeCatalog.tsx` | The Catalog view |
| `src/effects/effectCatalogGroups.ts` | Effect picker groups |
| `src/effects/TemporalSmoothHistory.ts` | History of Temporal Smooth nodes |

## Contracts and invariants

### Catalog entries

- The catalog reports what a registry declares and infers nothing from labels. A definition that has not declared fusion, state, unit, value format or ownership shows `unspecified` or `unknown`.
- `implementation: 'local'` means an owning compiler or the effect registry holds the implementation; `shared` appears only when the registry declares or references a shared one. Every effect entry is `local`, with its pipeline kind as backend and `frame-history` as state when it uses feedback or input history.
- `domains` are the graphs that actually offer a node, found by asking `addableEffectOperators` of one owner per graph (Image: Invert, Analog Signal Lab, Voronoi; 3D: Voxel Relief, Face Cables; Splat; Audio Math; Curves: Weave). Anchors and compiler-owned nodes are never offered and are attributed to their graph.
- A shared port name does not mean every graph can execute the node. Color grading, audio analysis and the field-backed camera and light settings are visible in the clip graph but have no operator entries; model, splat, Flock and voxel renderers keep their own executors.
- Catalog IDs keep control and image versions apart: `control:values.number` and `values.number` have their own parameter contracts.

### Categories, names and visibility

`operatorTaxonomy.ts` is the one presentation taxonomy; IDs never change for it. Menus first filter by what the owning graph can add, then group by category: Inputs, Values & Time, Math, Logic & Switch, Vector & Convert, Color & Mask, Coordinates & Lens, Sampling & Filter, Time & Motion, Patterns & Fields, Text & Glyph, Analog Signal, Geometry, Splat Transform, Splat Attributes, Crop & Fade, Shading, Particles, Forces & Physics, Tracking & Depth, Output & Render. Node cards show a short form ("Math", "Color Group").

- **Visibility:** `public` and `advanced` nodes appear in menus (advanced: most Fisheye areas, kernel and sequence tools, Cache Image); `internal` nodes (anchors, compiler resources) never do.
- **Families** show as one menu entry and switch their saved variant in the inspector: Value (Float, Integer), Switch (Value, Vector 2, Image), Luminance (Rec.709, Rec.601), sRGB to Linear and back, RGB to OkLCh and back, Primitive (Box, Sphere, Cylinder), Derivative, Smallest Component, Temporal Smooth and the adaptive math and vector families. The catalog keeps every concrete variant.
- **Names** are English Title Case nouns without type suffixes or implementation terms: Divide, not "Divide (IEEE)"; Split Vector, not "Split VEC2"; Face Tracker, not "MediaPipe Face Tracker". One concept has one name in every graph.
- **Effects** are grouped by look in `effectCatalogGroups.ts`; the registry `category` stays internal. Looks of one engine are styles of each other: the **Style** row switches in place, keeps the effect ID and keeps the values and keyframes of controls both looks share. A control only the new look has starts at its default; one only the old look has keeps its value for a switch back; a customized node graph restarts from the new look's default. Audio effects have six groups: Level & Channels, EQ & Filter, Dynamics, Repair, Time & Space, Character & Advanced.
- **Text:** descriptions and synonyms live in `catalogText.ts`, keyed by catalog ID. Menus, effect pickers, the Catalog view and `searchNodeCatalog` all search them.

### Port contracts

`portContracts.ts` defines each signal type with a label, a description and its accepted formats. The same contracts feed card labels and colours, port hover details, the catalog, connection menus and graph validation. Two ports connect only when their types match and their formats overlap: relative and calibrated depth are both Depth, but only calibrated depth enters Depth to Mesh. Image-graph signals stay strict (alpha is not number, rgb is not vec3). Collapsed group ports keep the restrictions of the ports they stand for.

Shared validation checks signal semantics, formats, single versus repeated inputs, recorded dependencies and cycles before a connection changes. Domain registries keep their executable operators and parameter schemas; adapters map their saved definitions to the common ports.

### Adaptive families

Math and vector split/combine families declare adaptive ports. Connecting another signal picks the executable variant for the current owner and, where needed, propagates through connected adaptive nodes. Existing cables and fixed boundaries constrain the choice, and an edit that cannot be satisfied is rejected as a whole. No image, audio or geometry conversion is inferred.

**Audio Math Graph** lifts Add, Subtract, Multiply, Divide, Min, Max, Clamp, Abs, Sin, Cos, Floor, Fract and Mix over audio samples; constants broadcast across the samples of each channel. Audio has its own executor: a matching label never routes an image shader into audio or mesh processing. Curve graphs share the same pointwise table ([Curve graphs](./Node-Curve-Internals.md)).

### Node groups and saved instances

Node groups are versioned compositions of existing operators, extracted from primitive regions instead of new effect-specific GPU code. Exact structural recognition lets compatible effects share them without crossing saved group boundaries; expanding a group shows its ordinary nodes, and editing the inside detaches that instance. A group that needs an atlas or a previous frame still needs a resource-owning effect around it. The groups and how the effects use them: [The bundled node groups](./Node-Groups.md).

- Saved graphs keep packed instances and wire their public ports by name.
- When a definition's ports change, `OperatorCompositionBody.legacyInputs` (set through `extractImageComposition({ legacyInputs })`) lists the earlier inputs and the inner endpoints they fed. Expansion routes such a port to exactly those endpoints, so old wiring loads unchanged. Bright Pass declares `sample-energy-value` this way, for Glow graphs saved with the alpha-aware recipe.
- A port that is neither current nor legacy fails expansion. `matchesEffectRecipe` treats that as "not this recipe" instead of throwing, and a failed effect migration names the effect.

### Composed coordinate nodes

Cartesian to Polar (position and center to radius and angle), Mirror Repeat (value and period to a reflected value) and Polar to Cartesian (radius, angle and center to position) are compositions with explicit public ports; angles are radians. Their bodies hold ordinary coordinate and math nodes and expand inline in the image compiler, so matching primitive patterns in other effects can adopt them. The Value family has Float and Integer variants; Integer truncates toward zero and keeps the number-port contract.

### Random nodes

Image graphs hash a Vector 2 key to a number in [0, 1) with one **Random** node whose **Algorithm** choice switches between two variants:

- **Random (Hash)** (`noise.hash2d.vec2`): the original sine hash that older effects keep. It shows diagonal stripes on cell grids and loses quality on large keys.
- **Random (Integer Hash)** (`noise.hash2d-pcg.vec2`): a lowbias32 bit mix plus PCG2D on the exact float bits, uniform for any key and bit-identical on the GPU and in the CPU evaluator. Glitch and Film Prism use it. Feed it whole numbers below 2^24: the GPU computes keys in 32-bit floats and the CPU in 64-bit, so only such integers reach the hash as the same bits.

**Random (Cell)** (`noise.cell-hash.vec2`) rounds its input down and hashes the cell with PCG2D, one value per whole-number cell, identical on every GPU and in the software renderer. Film Grain blends four of them into value noise; Vignette uses two per pixel as dither.

**Fractal Noise** (`noise.fractal2d.vec2`) is gradient noise at a Position in noise cells, summed over 1 to 8 Octaves (each doubles the frequency and is turned by 37.5°) with Roughness 0 to 1 as each octave's share. It returns 0 to 1 around 0.5. Its lattice hash is PCG2D, so it stays clean at large positions; GPU and CPU match within float rounding. Acuarela builds its paper and blooms from it.

### Cache Image and Temporal Smooth

**Cache Image** (`image.materialize`) stores an image expression in an internal `rgba16float` pass that later nodes sample.

- **Resolution** (Full, 1/2 … 1/1024, default Full) renders the cache at that fraction of the frame, at least one pixel, read back with normalized UV: a smooth, cheaper copy. It decides texture sizes before rendering, so it is fixed: it cannot be animated or bound, and the compiler says so. Glow builds its bloom pyramid from ten such levels.
- **Max size (px)** (0 to 8192, default 0 = full) caps the longer side further, for statistics such as Chroma Key's 64 px screen grid and 1 px screen colour. It can be bound to an effect parameter; a bound value is read once per compile and a change recompiles. The smaller of the two sizes wins, and a resolution node inside the pass reports the reduced size.

**Temporal Smooth** (`image.temporal-smooth`, and `image.temporal-smooth.scalar` for per-pixel values such as key masks) returns `mix(current, previous, amount)` with its own previous result. **Amount** is 0 to 0.98, default 0.6, keyframeable; a connected Amount input overrides it. The compiler lowers the node to mix and conversion operators plus a materialized result that `TemporalSmoothHistory` keeps per node, effect and history scope. It advances on the next frame, holds on a re-render of the same frame and restarts from the current frame after seeks, loops, export start, graph edits and reverse steps. Cleared history is transparent. Contexts without a history owner pass the current frame through; node previews read the committed history and never advance it.

### Text in any image graph

**Text Atlas** renders its own typed characters (up to 256) in a chosen font and weight into a cached glyph atlas, with no glyph effect around it, so any general image graph can hold it. It outputs the atlas, glyph count, columns and rows. **Sample Glyph** reads one glyph from a connected atlas: atlas, columns and rows, an **Index** (rounded to the nearest glyph) and a **Local UV** in 0 to 1, top-left origin; it returns the coverage. The row is derived from the glyph centre, so computed integer indices stay exact on the GPU. Compute effects (Voronoi, Pixel Sort, Quadtree Zoom, Contour) and Analog Signal Lab do not offer Text Atlas.

### Motion operators

| Node | Contract |
|---|---|
| Optical Flow | Reference and target image, signed interval; RG velocity in UV per second, B confidence, A validity |
| Source Motion | Source UV, delay, analysis interval (0 to 1 s), lookback and Time factor; explicit source times, video clips only |
| Temporal Deformation | Motion field, delay gradient (seconds per output pixel), resolution; max and min stretch, confidence, signed Jacobian |
| Motion Confidence | Confidence-weighted neighbouring vectors, radius as a fraction of the longest edge; disagreement lowers confidence |
| Directional Smooth | Image, pixel direction, radius, strength mask; nine taps, unchanged at zero strength |
| Mask Overlay | Image, scalar mask, RGB colour, opacity; keeps alpha, renders in exports too |

Optical Flow runs bounded low-resolution passes. Source Motion uses shared source decoding and its own bounded analysis atlas; **DIS cached source pairs** switches it to a WebGPU DIS estimator on real adjacent source frames (Gaussian pyramids, overlapping patch search, forward/backward check), sampled at each output pixel's source time. Slit Scan uses DIS for its stretch mask and leaves the red overlay out of exports. The estimates fail at occlusions, weak texture and large motion; they never invent missing frames.

### Face and depth operators

`source.face-landmarks` and `source.saved-depth` are executable references to existing source artifacts. They appear as Video Source outputs; connecting one creates a clip- or effect-local reference, and no payload is copied. Saved depth is already calibrated, connects straight to `geometry.depth` and must pass the bake's source, timing, pose and mapping checks.

```text
media.source → tracking.face → tracking.smooth → tracking.anchors → simulation.rope
                                     └──→ geometry.face ──────────────┐
media.source → depth.estimate → depth.calibrate → geometry.depth ─────┤
                                                                      ↓
                                                        geometry.merge-surface
                                                                      ↓
                                                    collision.mesh / render.cables
```

| Operator | Implementation |
|---|---|
| `tracking.face`, `tracking.smooth` | MediaPipe tracking series in `landmarkTracking/`; `samplePreciseFace` (`preciseFaceSampling.ts`) |
| `depth.estimate`, `depth.calibrate` | Local depth worker and model; `calibrateCableDepth` |
| `geometry.face`, `geometry.depth` | `landmarksToMesh` (`geometry/mesh.ts`), `depthToMesh` (`geometry/depthMesh.ts`) |
| `geometry.merge-surface`, `collision.mesh` | `mergeSurfaceMeshes`, `meshCollision` (indexed mesh, independent of MediaPipe) |
| `simulation.rope`, `render.cables` | Cable solver; 2D cable pass or saved native 3D geometry |

- The geometry functions in `src/services/operators/geometry/` own no clip, store or effect state; the bake adapter maps landmarks and depth into one coordinate system. Native rendering and depth collision consume the same merged exterior, clipped at the image edges.
- Without a reference geometry, `depth.calibrate` normalizes relative to the image. Saved depth belongs to its owning cable effect; copying that effect keeps the reference local to the copied bake.
- `geometry.merge-surface`, shown as **Stitch Surfaces**, stitches a face mesh with a closed UV outline into background depth geometry: outline cut, clipped exterior, seam blend and subdivision. It is not a general mesh union. Primary geometry keeps its exact tracked coordinates and UVs.
- `forces.wind` (`wind.ts`) is shared with Flock; `tracking.smooth` filters landmarks motion-adaptively and skips missing detections.
- The cable executor supports one tracked face, one relative depth branch and the rope solver. Inconsistent landmark sources or collision geometry are rejected instead of running another graph.
- Transform and smoothing are typed families that keep their input signal: UV transform, Clip Transform (scene) and Smooth Landmarks. Mesh or image variants need their own data contracts and executors; a catalog label alone adds nothing.
- `surface.hybrid`, `collision.face` and `collision.surface` exist only for migration: they are hidden from the catalog, replaced on read and saved in the new form on the next mutation or bake, without re-running MediaPipe or replacing saved depth.

### Image-surface scene operators

`image.frame` provides the decoded image, `texture.uv` composes UV transforms and `texture.image` maps the frame to a texture. `material.surface` applies tint and opacity or a solid colour; its Roughness, Metallic and Emission are used by the path tracer, and by the raster on meshes (a GGX highlight per light), while a plane stays unlit in the raster. `geometry.plane` creates a sized plane, `geometry.source` references the clip's baked geometry, `scene.mesh` pairs geometry with material, `scene.clip-transform` applies the clip matrix and keyframes once, and `scene.render` outputs the object with the timeline's camera and light references.

`compileSceneGraph` (`sceneGraph.ts`) follows connected ports, independent of node order and layout, and its plan reaches the native plane and Face Cables shaders. Definitions are saved under `clip.nodeGraph.scene`; Face Cables keeps its definitions and groups in `effect.params.operatorGraph`. Only definitions and portable bake data are saved, never GPU or runtime handles.

### Adding an operator

1. Search the live catalog and these registries first.
2. Reuse the existing pure implementation, or extend its contract with compatible defaults. Add a domain adapter only where execution is supported.
3. Declare typed ports, parameter defaults, keyframe support and invalidation in the registry, a description and synonyms in `catalogText.ts`, and controls through the shared inspector primitives.
4. Validate structure and executor constraints before a mutation commits. History, persistence, preview and export use the same definition.
5. Test a real output change, project compatibility and the UI connection.

## Tests

| Test | Covers |
|---|---|
| `nodeTaxonomy.test.ts` | Every operator categorized, every effect grouped and described, no duplicate menu names |
| `operatorCatalogMatrix.test.ts` | Execution and family facts, formats, ranges, undeclared metadata |
| `agentNodeCatalog.test.ts` | The agent view: whole inventory, control and image IDs apart, no implementation bodies |
| `nodePortContracts.test.ts` | Signal contracts and format overlap |
| `legacyCompositionInputs.test.ts` | `legacyInputs` routing |
| `imageTemporalSmooth.test.ts` | Temporal Smooth history policy |
| `cacheImageScaleAndCellHash.test.ts` | Cache Image Resolution, Random (Cell) |
| `fractalNoiseOperator.test.ts`, `imageTextAtlas.test.ts` | Fractal Noise, Text Atlas and Sample Glyph |
| `faceCables.test.ts`, `surfaceOperatorGraph.test.ts`, `sceneOperatorGraph.test.ts` | Face, depth and scene operators |

All files are in `tests/unit/`. Run them by name: `npx vitest run tests/unit/nodeTaxonomy.test.ts`.

## Debugging

- Open **Catalog** in the Nodes inspector with **Technical details** on to see what a registry declares for a node: family, execution, state and consumers.
- An entry with `unspecified` fusion or state, or `unknown` implementation, is a definition that has not declared it yet; declare it in the registry rather than in the catalog.
- `getNodeDefinitions({ ids, detail: "full" })` returns the complete contract an agent sees ([Node tools for agents](./Node-Agent-Tools.md)).
- A node missing from a menu but present in the catalog is either `internal` or not offered by that graph's owner: check `addableEffectOperators` for the owner.
