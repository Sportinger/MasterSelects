# Operator Graph Compiler

For developers and agents. User docs: [Nodes](./Node-Workspace.md) and [Adding nodes](./Node-Adding.md).

The image compiler turns an effect's typed node graph (`effect.operatorGraph`, domain `image`) into GPU work. Each render pass becomes one WGSL function plus a CPU reference evaluator of the same plan, so a fine-grained graph costs no extra passes: a pass boundary appears only where a node needs the finished image of an earlier stage. The per-effect graphs that run on it are described in [Effect system](./Effect-System.md); the nodes themselves in the [Node Catalog](./Node-Catalog.md).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 230" role="img" aria-labelledby="ogc-diagram-title">
<title id="ogc-diagram-title">The saved graph is expanded and prepared, cut into passes at Cache Image and other pass boundaries, and each pass is compiled to a WGSL function and a CPU evaluator; bound parameters and time reach the passes as runtime uniforms</title>
<defs><marker id="ogc-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="150" height="56" rx="4"/>
<text x="22" y="44">effect.</text><text x="22" y="62">operatorGraph</text>
<rect class="docs-diagram-clip" x="190" y="20" width="160" height="56" rx="4"/>
<text x="202" y="44">Expand groups,</text><text x="202" y="62">bypass, shortcuts</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="380" y="20" width="150" height="56" rx="4"/>
<text x="392" y="44">Cut into</text><text x="392" y="62">passes</text>
<rect class="docs-diagram-clip" x="560" y="10" width="150" height="40" rx="4"/>
<text x="572" y="35">WGSL function</text>
<rect class="docs-diagram-clip" x="560" y="60" width="150" height="40" rx="4"/>
<text x="572" y="85">CPU evaluator</text>
<rect class="docs-diagram-clip" x="10" y="150" width="150" height="56" rx="4"/>
<text x="22" y="174">effect.params,</text><text x="22" y="192">keyframes</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="380" y="150" width="150" height="56" rx="4"/>
<text x="392" y="174">Runtime</text><text x="392" y="192">uniforms</text>
<rect class="docs-diagram-clip" x="560" y="150" width="150" height="56" rx="4"/>
<text x="572" y="174">Preview, export,</text><text x="572" y="192">node previews</text>
<path d="M160 48 L188 48" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
<path d="M350 48 L378 48" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
<path d="M530 40 L558 30" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
<path d="M530 56 L558 78" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
<path d="M160 178 L378 178" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
<path d="M530 178 L558 178" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
<path d="M710 30 L716 30 L716 178 L712 178" stroke="currentColor" fill="none" marker-end="url(#ogc-arrow)"/>
</svg>
<figcaption>Structure decides the compiled program; most value changes only fill its uniform slots.</figcaption>
</figure>

1. **Prepare.** `compileImageOperatorGraph` expands node groups (`expandOperatorCompositions`), checks that derivative inputs are root-local, applies bypassed groups, replaces filters that are identities at the current values (`bypassIdentityImageFilters`), materializes motion images and expands Temporal Smooth nodes into mix operators plus history.
2. **Validate.** Every input has at most one cable, the graph is acyclic, and only nodes reachable from Image Output (or from the previewed port) are compiled. Missing, duplicate, incompatible or cyclic wiring is an error, never a silent fallback to a default graph or a legacy shader.
3. **Cut.** `compileImageOperatorPassPlan` cuts the graph where a node's output must be a finished texture. Cache Image (`image.materialize`) and Segment Sort are pass boundaries. A kernel or sequence reducer (`image.kernel-grid-reduce`, `-rect-reduce`, `image.sequence-reduce`, `image.sequence-blend`) gets a cut only when it samples an image that already contains another such reducer upstream, so nested neighbourhoods are split. Segment Sort adds a colour-copy pass unless its input is already a full-size Cache Image or another sort. Each cut becomes an `rgba16float` resource with its producing pass; the rest of the graph stays inside one pass.
4. **Emit.** Each pass is compiled by the same instruction compiler (`compileImageOperatorTarget`, which also validates ports, types and single outputs) into a WGSL function (`evaluateImageGraph(vec4f) -> vec4f` for the inline case) and a CPU plan. Shared reachable nodes are evaluated once per pass, in the style of the register program of `scalarField.ts` and the edge traversal of `sceneGraph.ts`.
5. **Run.** Bound parameter values, timeline time and resolution arrive as runtime uniforms. Preview, export and node previews run the WGSL on the GPU; the CPU plan is the reference and the software path of the Worker render host (`workerSoftwareImageGraphs.ts`; that host is gated by `flags.workerFirstRenderHost`, default `false`). A plan without capabilities and passes can run inline in the compositor's layer effect stack (`layerEffectStack.ts`); any other plan runs as a fullscreen effect. Editing connections, constants or bypass changes the compiled program.

Compute effects (Voronoi, Pixel Sort, Quadtree Zoom, Contour) have graphs of domain `compute-image`: `computeImageGraph.ts` adds their seed and jump-flood stages and compiles the image part with `compileImageOperatorGraph`. Analog Signal Lab compiles its image islands, Display Resolve included, with the same compiler ([Analog Signal Lab](#analog-signal-lab)).

## Key files

| File | Role |
|---|---|
| `src/services/operators/imageOperatorGraph.ts` | Entry points, per-pass instruction compiler, port validation |
| `src/services/operators/imageOperatorPlan.ts` | Preparation, acyclic and single-input checks, pass cuts |
| `src/services/operators/imageEffectRuntimePlan.ts` | Uniforms-only update or recompile |
| `src/effects/ImageGraphPassRuntime.ts` | Runs the passes of a plan |
| `src/engine/render/layerEffectStack.ts` | Inline or fullscreen per plan |
| `src/services/operators/imageOperatorWgsl.ts`, `imageOperatorWgslEmitter.ts` | WGSL emission |
| `src/services/operators/imageOperatorEvaluation.ts` | CPU evaluator |
| `src/services/operators/imageOperatorScopes.ts` | Sampling and kernel scopes |
| `src/services/operators/imageOperatorParameters.ts`, `imageOperatorRuntimeUniforms.ts` | Uniform slots and packing |
| `src/services/operators/imageOperatorMigration.ts` | Default Invert graph, ID upgrades |
| `src/services/operators/imageOperators.ts` | Image operator registry |
| `src/services/operators/computeImageGraph.ts` | Compute effect graphs |
| `src/services/operators/analogSignalGraph.ts` | Analog Signal Lab stages |
| `src/services/operators/colorEffectGraphs.ts`, `legacyColorEffectGraphs.ts` | Colour effect graphs, current and saved |
| `src/services/operators/cellGridRecipes.ts`, `mirrorRecipes.ts` | Pixelate, Mirror, RGB Split |

## Contracts and invariants

### Storage and ownership

- The graph is saved in `effect.operatorGraph`; `effect.params` keeps parameter and keyframe ownership. Older `params.operatorGraph` values are validated and migrated on load. Invalid data never selects a default graph silently.
- Layout, groups and local constants travel with the graph through save, load and history. Incomplete wiring stays visible and pauses the effect until it is repaired.
- `image.resource-input` is compiler-internal and refused in a saved graph.
- Voxel Relief and Face Cables keep their specialised compilers, with their own GPU and simulation code, and read the canonical graph through adapters.

### Signals and reuse

- `image.frame` (from `sceneOperators.ts`) is the decoded-frame source and `values.number` the scalar value node; a value node resolves its effect-parameter binding or carries a clip-local literal in `constants`.
- Signals are strict: no implicit cross-type broadcast. Image pixels cross explicit `convert.image-to-vec4` and `convert.vec4-to-image` boundaries; the UI may label Vec4 components R, G, B, A without changing saved port IDs.
- Families have typed variants: `math.subtract.scalar` uses the `number` signal, separate from the per-voxel `field` subtraction of `scalarField.ts`, and `math.subtract.rgb` is available too; `vector.split.vec2|vec3|vec4` and the matching combines come from one family.
- The default Invert graph is structural: one shared value `1`, three `math.subtract.scalar` nodes and a Vec4 split and combine, with alpha on its own edge. It runs in the inline compositor and in fullscreen effect chains and adds no pass.

### Colour and alpha

- RGB keeps the source texture's colour encoding; the compiler adds no colour-space conversion. Alpha is straight alpha.
- Worker presentation samples known opaque VideoFrame formats as external textures. Alpha-bearing or unknown formats are uploaded as textures with `premultipliedAlpha: false`, because Chromium's external-texture path returned premultiplied RGB for a straight-RGBA fixture. The upload costs a texture copy, no pass, and avoids a shader-side division that would corrupt sources already in straight RGB.
- Recipes that sample neighbours (Pixelate, Mirror, RGB Split) read a premultiplied `rgba16float` copy cached in its own pass and unpremultiply the result, so transparent pixels do not bleed into visible ones.

### Runtime uniforms

- Bound scalar parameters are runtime uniform slots, not shader literals. Their sampled values change without changing the structural program key, so keyframe playback reuses GPU pipelines. Three kinds of value change the plan and recompile it: a filter that becomes or stops being an identity (`imageFilterShortcutKey`, when a value crosses zero or an overlay gate), Cache Image's Max size and Segment Sort's settings, which are read once per compile. `imagePlanResourceSignature` compares them to choose between a uniforms-only update and a recompile. Repeated references to one binding share a slot; unbound node constants stay structural literals.
- A plan carries at most 64 scalar values (`IMAGE_OPERATOR_PARAMETER_CAPACITY`), packed into a 256-byte block by one helper for compositor, fullscreen, node-preview and worker paths. Time and resolution follow in a 16-byte block. These slots are not a second saved parameter store.
- A graph-local numeric constant has one Min, Max and Default preference shared by its inline control and the inspector. The preference stays in the editor; the value stays in the node's `constants`. Registry bounds apply until the user changes them. `values.number` accepts any finite literal within the chosen range; operators with domain limits keep their registry bounds.

### Time and resolution

- Timeline time is a runtime context input, not a saved parameter or shader literal: seeking back reproduces the same result without rebuilding a pipeline. Nested compositions use their own clock, node previews receive the clock of the render they inspect, and static thumbnails without a composition use time 0. Time must be finite.
- Image resolution is a runtime context value, independent of parameter storage and pipeline keys, and must be positive and finite.
- Effects whose graphs read fragment context (Vignette's normalized fragment coordinate, Scanlines and Grain with time) run on the fullscreen effect path, not the pixel-only inline stack, and stay one pass.

### Sampling image expressions

The image input of **Sample Image** denotes the connected upstream expression, not a saved texture. Sampling at another UV evaluates that expression again at the requested coordinate, upstream math and coordinate nodes included. Coordinate scopes are shared within one shader, so sampling and branches add no pass per node. The CPU evaluator needs an explicit source-sampling callback; GPU adapters bind the existing input texture and sampler, with their clamp and filter behaviour.

**Kernel Sum (Grid)** and **Kernel Sum (Rect)** evaluate their sample and weight once per tap. Values in that expression that do not depend on the Kernel Index, directly or through a sampled image chain (a noise field at the pixel position, for example), are hoisted: evaluated once in the enclosing scope and passed into the kernel term as arguments (`kernelInvariantValues`, `captures` on the kernel scope). The CPU evaluator reads them lexically. Results do not change. Acuarela's two 7 × 7 washes take about 3 ms per 1080p frame together; one wash with its noise fields evaluated per tap costs about 9 ms.

### Effects on the compiler

The graphs of single effects are documented in [Effect system](./Effect-System.md); the compiler-relevant contracts:

- **Colour effects** (Brightness, Contrast, Saturation, Vibrance, Exposure, Levels, Hue Shift, Temperature): a bound parameter clamped to its `renderMin`/`renderMax` (`<param>-clamped`) feeds one shared recipe block: Brightness Curve, Contrast Curve, Exposure (Stops) and White Balance (both between sRGB to Linear and Linear to sRGB), Saturation (Gamut-Safe, also for Vibrance) or Hue Rotate (OkLCh). Alpha goes straight from split to combine, and each original parameter ID, default and keyframe binding stays authoritative. Graphs saved before 2026-10 keep their original DAGs (`legacyColorEffectGraphs.ts`) and their look. The worker software path evaluates them on the CPU, with CPU references of the sRGB transfer and OkLCh conversions in `imageColorSpaceSemantics.ts`. Formulas: [Editable color effect graphs](./Effect-System.md#editable-color-effect-graphs).
- **Threshold** uses Rec.709 luminance and a strict greater-than, so a value equal to the level stays black. **Posterize** evaluates `floor(rgb * max(levels, 2)) / (max(levels, 2) - 1)` clamped to 0 to 1. Softness above 0 replaces the hard edge with a ramp; Brightness Only steps the brightest channel. Both keep alpha and their original parameter bindings.
- **Vignette** reads a normalized fragment coordinate, distinct from texture-transform UV, and measures the pixel distance from the centre (every corner at 1, Roundness 0 to 1 blending from the frame's shape to a circle) with a feather of at least 1.5 px and multiplies only RGB. Vignettes saved before 2026-10-21 keep their UV-ellipse graph.
- **Scanlines and Grain** animate with timeline time, deterministically: a paused frame does not change. Grain draws its noise with Random (Cell) nodes and an explicit Seed (default 0); Film Grain blends three turned layers of smooth noise measured in pixels of a 1080p frame, with optional colour grain; Scanlines fades lines that would alias. Vignette, Scanlines and Grain saved before 2026-10-21, and such effects without a saved graph, get their earlier graphs (`contextualEffectGraphs.ts`, picked by `stylizeRecipes.ts`); the old wall-clock animation cannot be reproduced in export or after a reload.
- **Pixelate** averages each cell in two more cached passes, rows then columns, in cells measured in pixels of a 1080p frame and anchored at the frame centre. **Mirror** folds the offset from its centre along the on-screen angle. **RGB Split** reads red and blue at opposite offsets (or scaled about the centre in Lens mode) and green at the pixel; alpha is the largest of the three. **Frame Edges** sets what Mirror and RGB Split read outside the frame: mirrored, clamped or transparent.

### Analog Signal Lab

Analog Signal Lab stores its chain in `effect.operatorGraph` too: Frame → PAL Encode → RF Channel → VHS Transport → Receiver Analyze → PAL Decode → Display Resolve → Image Output. Its effect parameter IDs stay the bindings for the numeric controls, decoder mode and tape speed, so preview, playback and export read the same values. A disconnected required stage leaves the graph visibly incomplete and pauses the effect. The graph is validated and compiled once per structure (layout and folders do not count); new values from keyframes, MIDI or Live Notes are only bound into the compiled stages and the Display Resolve uniforms (`prepareAnalogSignalStructure`, `bindAnalogSignalStructure` in `analogSignalGraph.ts`), so a live-driven effect never recompiles per value.

## Tests

| Test | Covers |
|---|---|
| `imageOperatorCompiler.test.ts` | Compilation, validation, Invert |
| `imageOperatorRuntimeUniforms.test.ts` | Slots, packing, time and resolution |
| `imageGraphPassRuntime.test.ts`, `imageGraphPipelineCache.test.ts` | Pass plans, pipeline reuse |
| `imageGraphSampling.test.ts`, `imageOperatorScopeAnalysis.test.ts` | Sample Image, scopes |
| `imageKernelInvariantHoisting.test.ts` | Kernel hoisting |
| `imageGraphMigrationPreservation.test.ts`, `imageOperatorProjectPersistence.test.ts` | Saved graphs, migration |
| `imageGraphRenderIntegration.test.ts`, `imageGraphLifecycleParity.test.ts` | Render paths, preview and export parity |
| `colorEffectGraphPersistence.test.ts`, `mirrorPixelRecipes.test.ts` | Colour, mirror and pixel graphs |
| `computeImageGraph.test.ts`, `imageSegmentSortCompiler.test.ts` | Compute graphs, Segment Sort passes |
| `analogSignalGraphCompiler.test.ts` | Analog Signal Lab stages |

All files are in `tests/unit/`. Run them by name: `npx vitest run tests/unit/imageOperatorCompiler.test.ts`. The browser GPU probe `tests/browser/image-worker-gpu-check.ts` checks source pixels on their own and then compares the edited graph's output with the CPU reference, for VideoFrame and ImageBitmap inputs.

## Debugging

- A graph that does not render is usually paused as incomplete: `getOperatorGraph({ clipId, effectId })` returns the status and its reason ([Node tools for agents](./Node-Agent-Tools.md#reading-and-editing-operator-graphs)).
- Compiler errors name the problem directly: "Image input … is connected more than once", "Image graph contains a cycle", "requires a root-local input expression".
- A node's port preview compiles the graph up to that port (`compileImageOperatorPreview`), so a wrong value can be traced stage by stage in the Nodes panel.
- The CPU evaluator is the reference: when GPU output and the CPU plan disagree, the WGSL emission or a resource binding is at fault, not the graph.
