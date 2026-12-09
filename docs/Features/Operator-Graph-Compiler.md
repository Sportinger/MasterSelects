# Operator Graph Compiler

The local image compiler is the first shared compiler IR for image effects. It lowers the reachable, typed DAG to one inline WGSL function and a CPU reference plan; graph granularity therefore does not add render passes. Invert is expressed structurally as one shared scalar `1`, three `math.subtract.scalar` nodes, and typed Vec4 split/combine rather than a color-specific arithmetic primitive.

## Reuse gate

- `image.frame` remains the existing canonical decoded-frame source from `sceneOperators.ts`.
- `values.number` remains the canonical scalar value node and resolves its existing effect-parameter binding; a node may alternatively carry a clip-local literal in `constants`.
- Existing `math.subtract` in `scalarField.ts` operates on a per-voxel `field`. It cannot be reused for a uniform scalar without weakening port compatibility, so the image compiler registers the typed family variant `math.subtract.scalar` using the existing `number` signal.
- `math.subtract.rgb` remains an available typed family variant, while the default graph exposes each channel through scalar subtraction. No implicit cross-type broadcast is accepted.
- `vector.split.vec2|vec3|vec4` and matching combine variants are generated from one registry family. Image pixels cross explicit `convert.image-to-vec4` and `convert.vec4-to-image` boundaries; UI may present Vec4 components as R/G/B/A without changing persisted port IDs.
- The compiler was checked against the register-program approach in `scalarField.ts` and the real-edge traversal in `sceneGraph.ts`. It similarly evaluates shared reachable nodes once and rejects missing, duplicate, incompatible, or cyclic wiring.
- Existing inline invert in the compositor remains the rendering integration target. The compiler produces `evaluateImageGraph(vec4f) -> vec4f`, so the graph can replace its boolean branch without adding a pass.

RGB values preserve the source texture's color encoding; this first package does not introduce a color-space conversion. Alpha is straight alpha and is carried on an explicit edge around RGB inversion.

Worker presentation retains external-texture sampling for known opaque VideoFrame formats. Alpha-bearing or unknown formats use an explicit texture upload with `premultipliedAlpha: false`: the tested Chromium external-texture path returned premultiplied RGB even for a raw straight-RGBA fixture. This upload adds no render pass, but does incur a texture copy. It avoids a shader-side alpha division that would corrupt implementations already returning straight RGB. The browser GPU probe checks source pixels independently, then compares the edited graph output against the CPU reference for both VideoFrame and ImageBitmap inputs.

## Current boundary

Invert uses this graph in both the existing inline compositor and ordered fullscreen effect chains. Editing connections, constants, or bypass changes the compiled program. The default graph keeps alpha unchanged and retains the existing number of render passes.

Graphs are stored in `effect.operatorGraph`; `effect.params` retains parameter and keyframe ownership. Old serialized `params.operatorGraph` values are validated and migrated on load. Invalid data never silently selects a default graph. Graph layout, groups, and local constants travel with the graph through save/load and history. Incomplete wiring remains visible and pauses execution until repaired.

Bound scalar parameters are runtime uniform slots, not shader literals. Their
sampled values update independently of the structural program key, allowing
keyframe playback to reuse GPU pipelines. Repeated references to one binding
share a slot; unbound node constants remain structural literals. The common
portable program carries at most 64 scalar values, packed into a 256-byte block
by the same helper for compositor, fullscreen, node-preview, and worker paths.
These runtime slots are not a second persisted parameter store.

A graph-local numeric constant uses one Min/Max/Default preference in both its inline control and inspector. These control preferences stay local to the editor and do not duplicate the value in project data; the current value remains in the node's `constants` inside `effect.operatorGraph`. Registry bounds and defaults are used until the user customizes them. `values.number` accepts any finite literal within the chosen UI range, while operators with domain limits continue to enforce their registry bounds.

This is the initial image-effect migration. Other effect families and the persistent Color Nodes model still require migration. The existing specialized Voxel and Face Cables compilers consume the canonical graph through adapters; their GPU and simulation implementations are retained.

Analog Signal Lab also stores its editable chain in `effect.operatorGraph`. Its canonical path is Frame → PAL Encode → RF Channel → VHS Transport → Receiver Analyze → PAL Decode → Display Resolve → Image Output. The existing effect parameter IDs remain the bindings for numeric controls, decoder mode and tape speed, so the same project values feed graph preview, playback and export. Disconnecting a required stage leaves the saved graph visibly incomplete and pauses that effect until repaired. The graph is validated and compiled once per structure (layout and folders do not count); new parameter values, from keyframes, MIDI or Live Notes, are only bound into the compiled stages and the Display Resolve program's uniform slots, so a live-driven effect does not recompile per value (`prepareAnalogSignalStructure` / `bindAnalogSignalStructure` in `analogSignalGraph.ts`).

Brightness, Contrast, Saturation, Vibrance, Exposure, Levels, Hue Shift and Temperature use the same canonical image graph owner. Since the 2026-10 rebuild their default graphs (`colorEffectGraphs.ts`) are a bound, range-clamped parameter (`<param>-clamped`, from the parameter's `renderMin`/`renderMax`) feeding one shared recipe block: Brightness Curve, Contrast Curve, Exposure (Stops) and White Balance (both between sRGB to Linear and Linear to sRGB), Saturation (Gamut-Safe, also used by Vibrance) and Hue Rotate (OkLCh); formulas in [Effect system](./Effect-System.md#editable-color-effect-graphs). Alpha travels directly from split to combine. Graphs saved before the rebuild keep their original DAGs (`legacyColorEffectGraphs.ts`: `clamp(rgb + amount)`, `clamp((rgb - 0.5) * amount + 0.5)`, Rec.601 luma mix, encoded `exp2` exposure, affine temperature offsets, HSV hue) and render exactly as before; the shared Saturation and Contrast blocks are extracted from them. Each original parameter ID, default and keyframe binding remains authoritative. The worker software path evaluates these graphs on the CPU (`imageOperatorEvaluation.ts`, with CPU references of the sRGB transfer and OkLCh conversions in `imageColorSpaceSemantics.ts`).

Threshold and Posterize are canonical pointwise graphs too. Threshold computes Rec.709 luminance and uses a strict greater-than comparison, so a value equal to the level remains black. Posterize evaluates `floor(rgb * max(levels, 2)) / (max(levels, 2) - 1)` and limits the result to 0–1. With Softness above 0 both replace the hard edge with a smooth ramp, and Posterize's Brightness Only steps the brightest channel instead of each one. Both retain source alpha and their original parameter bindings.

Vignette is a canonical contextual image graph. Its normalized fragment-coordinate source is distinct from texture-transform UV: the graph measures the pixel distance from the centre (every corner at 1, Roundness blending from the frame's shape to a circle), computes a smooth edge factor with a minimum 1.5 px feather, and multiplies only RGB while preserving alpha. Its Amount, Size, Softness and Roundness bindings keep their keyframes; Roundness is 0–1 since 2026-10-21, and Vignettes saved earlier keep their UV-ellipse graph (see [Effect system](./Effect-System.md#editable-color-effect-graphs)). Because the graph requires fragment context, Vignette remains on the existing fullscreen effect path rather than the pixel-only inline stack.

Scanlines and Grain extend this contextual path with explicit composition timeline
time. Time is a runtime context input, not a saved parameter or shader literal;
seeking back to the same time reproduces the same result without rebuilding a
pipeline. Nested compositions use their own composition clock. Node previews
receive the same clock as the render they inspect.
Static thumbnails without composition context use explicit time `0`.

Their graphs reuse scalar/vector math, normalized UV, Rec.709 luminance and RGB
composition. The added reusable operations are timeline time, scalar sine, Vec2
addition and Vec2 dot product. Grain draws its noise with Random (Cell) nodes,
including an explicit Seed parameter (default `0`); it is not a noise black box.
Film Grain blends three turned layers of smooth noise, measured in pixels of a
1080p frame, with optional color grain; Scanlines fades lines that would alias.
Both preserve alpha and remain one fullscreen pass.

This intentionally replaces the previous wall-clock animation of these two
effects with deterministic timeline animation, including legacy effects loaded
without a graph. A paused frame no longer changes with elapsed wall time. Effects
saved before 2026-10-21 keep their earlier graph and look (`stylizeRecipes.ts`);
the old browser-clock epoch cannot be reproduced during export or project reload.

## Sampling image expressions

Pixelate, Mirror and RGB Split use the same canonical graph and a shared Sample
Image operator. Its image input denotes the connected upstream image expression,
not a saved texture handle. Sampling at another UV re-evaluates that expression
at the requested coordinate, including upstream pointwise math and coordinate
nodes. The compiler shares coordinate scopes within one shader; sampling and
branches do not create a render pass per node. CPU evaluation requires an
explicit source-sampling callback, while GPU adapters bind the existing input
texture and sampler. Existing clamp/filter behavior is retained.

Kernel reductions (Kernel Sum Grid/Rect) evaluate their sample and weight once per tap.
Values in that expression that do not depend on the Kernel Index (directly or through a
sampled image chain), such as a noise field at the pixel position, are hoisted: the
compiler evaluates them once in the enclosing scope and passes them into the kernel term
as arguments (`kernelInvariantValues`, `captures` on the kernel scope); CPU evaluation
reads them lexically. Results are unchanged; Acuarela's two 7 x 7 washes now take about
3 ms per 1080p frame together, where one wash with its noise fields per tap took about 9 ms.

Image resolution is an explicit runtime context value, independent of parameter
storage and pipeline keys. All three recipes read a premultiplied rgba16float copy of
the frame, cached in its own pass, and unpremultiply the result, so transparent pixels
do not bleed into visible ones (`cellGridRecipes.ts`, `mirrorRecipes.ts`):

- **Pixelate** averages each cell in two more cached passes, first its row, then its
  column. Cells are measured in pixels of a 1080p frame and anchored at the frame centre.
- **Mirror** folds the offset from its centre along the on-screen angle.
- **RGB Split** reads red and blue at opposite offsets, or scaled about the frame centre
  in Lens mode, and green at the pixel. Alpha is the largest of the three reads.

Frame Edges sets what Mirror and RGB Split read outside the frame: mirrored, clamped or
transparent. Invalid or cyclic graphs remain errors instead of silently restoring the
legacy shader.
