[Back to Flock clips](./Flock-Clips.md)

# Flock internals

For developers and agents. User docs: [Flock clips](./Flock-Clips.md), [Build a swarm with nodes](./Flock-Nodes.md), [Sculptures, liquid and light](./Flock-Sculptures.md) and the effect page [Flocking](./effects/flocking.md).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 780 200" role="img" aria-labelledby="flock-arch-title">
<title id="flock-arch-title">clip.flock is validated and compiled into a program; the runtime runs GPU sessions per clip and consumer; FlockPass draws their state into the shared native scene, which preview and export both use</title>
<defs><marker id="flock-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="140" height="56" rx="6"/><text x="80" y="44" text-anchor="middle">clip.flock</text><text x="80" y="64" text-anchor="middle" class="docs-diagram-muted">FlockDefinition</text>
<rect class="docs-diagram-clip--alt" x="10" y="120" width="140" height="56" rx="6"/><text x="80" y="144" text-anchor="middle">Card · Nodes</text><text x="80" y="164" text-anchor="middle" class="docs-diagram-muted">AI tools</text>
<rect class="docs-diagram-clip" x="200" y="20" width="150" height="56" rx="6"/><text x="275" y="44" text-anchor="middle">validate +</text><text x="275" y="64" text-anchor="middle">compile</text>
<rect class="docs-diagram-clip" x="400" y="20" width="160" height="56" rx="6"/><text x="480" y="44" text-anchor="middle">FlockSimulation</text><text x="480" y="64" text-anchor="middle">Runtime</text>
<rect class="docs-diagram-clip--alt" x="400" y="120" width="160" height="56" rx="6"/><text x="480" y="144" text-anchor="middle">GPU sessions</text><text x="480" y="164" text-anchor="middle" class="docs-diagram-muted">preview · export · precompute</text>
<rect class="docs-diagram-clip" x="610" y="20" width="160" height="56" rx="6"/><text x="690" y="44" text-anchor="middle">FlockPass</text><text x="690" y="64" text-anchor="middle" class="docs-diagram-muted">native scene</text>
<rect class="docs-diagram-clip--alt" x="610" y="120" width="160" height="56" rx="6"/><text x="690" y="144" text-anchor="middle">checkpoints</text><text x="690" y="164" text-anchor="middle" class="docs-diagram-muted">GPU · IndexedDB</text>
<g stroke="currentColor" stroke-width="1.5" fill="none" marker-end="url(#flock-arch-arrow)">
<path d="M80 120 L80 82"/><path d="M150 48 L196 48"/><path d="M350 48 L396 48"/><path d="M480 76 L480 116"/><path d="M560 148 L606 148"/><path d="M560 136 L640 80"/>
</g>
</svg>
<figcaption>The definition on the clip is the only source; preview, export and precompute run separate sessions of the same compiled program.</figcaption>
</figure>

- **Effect.** The swarm is the `flocking` effect (`src/services/flock/flockEffect.ts`); the graph lives on `clip.flock`, its keyframes are `flock.node.*` properties of the clip. Legacy flock clips (`source.type === 'flock'`) are empty hosts that gain the effect entry on load. Removing the effect deletes the graph and its keyframes; bypass hides the swarm.
- **Graph.** `FlockDefinition` (`src/types/flock.ts`) is plain, versioned JSON: nodes with stable ids (no `.`, so they fit property paths), edges, exposed-parameter bindings, reusable group definitions, layout (stored apart, so moving a node never invalidates the simulation), loop and cache settings.
- **Operators** are JSON descriptors in `src/services/flock/operators/` (ports, params, invalidation class, bypass contract, instance limits) and map to `SignalOperatorDescriptor` for Signal IR. `flockMenuOperators.ts` files them under the shared node categories (`operatorTaxonomy.ts`).
- **Compiler** (`src/services/flock/compiler/`) expands groups, applies passthrough/mute bypass, lowers the graph to a bounded program and hashes it into topology / behavior / derived / appearance classes.
- **Runtime.** `FlockSimulationRuntime` owns persistent GPU sessions, source-time mapping, keyframe invalidation, checkpoints and precompute, in either realm (main thread or worker). An injected host supplies render notifications, status, assets and audio analysis; the main-thread registry is an adapter, so a worker uses the runtime without importing timeline or media stores.
- **Rendering.** `SceneFlockLayer` joins the shared native scene; `FlockPass` (`src/engine/native3d/passes/FlockPass.ts`) receives its runtime from the scene owner and draws branches from the GPU state buffers directly.
- **UI.** The Flocking card (`src/components/panels/properties/flock/`), the green Flock group on the clip canvas (`src/components/panels/nodes/flock/`, projection in `src/services/nodeGraph/clipGraphFlockProjection.ts`) and the preview guidance overlay (`src/components/preview/flock/`) all edit `clip.flock` through store actions.

## Key files

| Area | Location |
|---|---|
| Types | `src/types/flock.ts` |
| Operators, validation, compiler, time, presets | `src/services/flock/` |
| Store actions | `src/stores/timeline/flockClipSlice.ts` |
| CPU reference solver | `src/engine/flock/cpu/` |
| GPU sessions, renderer, pipelines | `src/engine/flock/gpu/` |
| WGSL | `src/engine/flock/shaders/` |
| Runtime, checkpoints, precompute | `src/engine/flock/runtime/` |
| Scene integration | `src/engine/native3d/passes/FlockPass.ts` |
| Card | `src/components/panels/properties/flock/` |
| Nodes group | `src/components/panels/nodes/flock/` |
| Preview handles | `src/components/preview/flock/` |
| AI tools | `src/services/aiTools/definitions/flock.ts` |

## Contracts and invariants

### Graph and validation

`validateFlockDefinition` and `checkFlockConnection` enforce typed ports, single-input occupancy (repeated inputs are evaluated in edge order), no cycles (temporal feedback belongs only to the Simulation node), required inputs, parameter ranges, operator versions, instance limits, group recursion and a capacity of at most 4 194 304. Unknown operators and newer operator versions are kept and reported, never dropped.

Invalid drafts are saved and inspectable with node-scoped diagnostics. Preview keeps the last valid image (status `stale`) and **export is blocked**.

Invalidation follows the hash classes: layout never changes a hash; appearance edits re-render only; behavior and keyframe edits resimulate from the earliest affected step; topology edits restart.

### Parameters and keyframes

Every graph parameter has the property path `flock.node.<nodeId>.<param>`, with `.x/.y/.z` for vectors and `.r/.g/.b` (0–255) for colours. Group instances override inner parameters as `<innerNodeId>__<param>` on the group node.

Flock keyframes use a **source-time basis**: their times are simulation source seconds, not clip-local seconds. The timeline, curve editor and store actions convert through `FlockTimeMapper`, so a split gives both halves the full history and the second half does not restart; trims and slips never shift flock keys; speed and reverse retime consistently; keys outside the visible source window are kept, just not drawn. Integer, boolean and enum parameters and every parameter with `topology` invalidation (Warm-up, fluid domain and cell size, Trails settings) are not keyframeable; the node inspector blocks their keyframe button.

The Preset row always names `clip.flock.presetId`, so it follows tools, the Nodes tab and undo. A flock preset replaces the whole graph, so it is not an `EffectPreset` of the effect definition. `FLOCKING_CARD_PRESET_IDS` lists the card's five presets; the rest appear under More swarms.

### Simulation

- Fixed source-time steps (30/60/120 Hz), independent of render FPS, viewer count or wall clock; rendering interpolates between the two adjacent steps.
- Packed 64-byte particle state (position, age, velocity, lifetime, smoothed forward, group, identity random, generation, emitter, neighbour count).
- Each step: deterministic births/deaths → spatial hash keys → bitonic sort by (cell, identity) → per-cell ranges → neighbour rules against the previous state, with deterministic stride sampling in dense cells and a neighbour limit → field forces, obstacles, boundary → integration with speed/acceleration limits → trail history rings.
- The TypeScript reference solver (`src/engine/flock/cpu/`) defines the semantics the WGSL mirrors and backs the unit tests.
- Sessions are keyed per clip and consumer (`preview`, pinned `export`, `precompute`), so several viewers never double-step one simulation.
- Sparse restart checkpoints (1 s, thinned under a memory budget) make backward seeks restore-and-replay. Seeking back and forth reproduces bit-identical particle state and pixels on the same device.
- Buffer sizes are admitted against device limits; an oversized swarm is reported as `unsupported`, never silently reduced. GPU device loss rebuilds sessions from source or checkpoints.
- 100 simulation units are one shared-scene world unit; the default frame is 2 world units tall.

### Pipeline gate

A session encodes nothing until the driver has accepted every compute pipeline it uses (`FlockPipelineGate`, `src/engine/flock/gpu/flockPipelineGate.ts`). A frame that encoded a rejected pipeline loses its whole command buffer in every browser (WebGPU spec), and Safari also leaves the encoder locked, so the next pass fails with `encoder state is invalid`.

- While verdicts are pending the clip shows `compiling` ("Preparing GPU pipelines…") for a frame and re-renders when they arrive. Export, precompute, the render worker (it holds its frame instead of failing it) and particle samples wait for them.
- A rejected required pipeline turns the clip `unsupported` with an error diagnostic naming the pipeline and the driver's compiler error, logged once per session; no simulation work is encoded, and export, precompute, the worker and particle samples fail with that message.
- The workgroup particle-to-grid transfer (`fluidP2GBlock`) is optional: when it is rejected the liquid runs the reference `fluidP2G` transfer (same fixed-point sums, slower), shows an info diagnostic and reports one non-fatal `GPU pipeline fallback used` error per page session (failure code `gpu_pipeline_fallback`) with the condensed compiler lines.
- The renderer draws a flock frame only once every pipeline that frame can use has a verdict (render, shadow, point-cache, compute rasterizer and path-trace pipelines, `FlockBranchRenderer.framePipelines`); until then flock draws nothing for that frame and requests a re-render. A standalone `FlockFluidGrid` that owns its particle order encodes the order reset into its first `encode` instead of submitting it from the constructor.

### Precompute and checkpoints

Precompute simulates a source range in a separate session with 0.25 s checkpoints, hands them to the preview session and, with *Persist for reopen*, writes them to IndexedDB (`masterselects-flock-cache`) under a key covering solver version, program semantics, behavior keyframes and GPU adapter. Quota errors are reported and never touch the editable definition. *Clear cache* drops GPU and persisted checkpoints of the clip.

- Readback submits copies of all state and trail sections before waiting for CPU access, so concurrent cache eviction cannot invalidate persistence. Snapshots evicted within a simulation batch are released after that batch is submitted.
- Identity-ordered auxiliary state (the APIC affine matrix) stays in its own GPU buffer and is appended after the canonical particle bytes in the persisted payload; import and adoption validate section sizes.
- Persistent precompute flushes each checkpoint interval to IndexedDB before advancing, sequentially. A quota failure stops the job and keeps the written prefix without claiming completion. Pruning reads only record keys.
- GPU retention uses a capacity-dependent budget: at least 16 MiB for small snapshots, up to 256 MiB for several, or one complete snapshot when that alone is larger. Particle, affine and trail bytes all count; capture, import, adoption and budget reductions enforce the same limit.
- An audio change during precompute cancels the run before mixed analysis state can be persisted or adopted. A graph or keyframe change cancels it too; keyframes are compared by content (`flockBehaviorKeyframeKey`), never by the array the preview hands in each frame, so a clip without keyframes runs to the end. The status names the reason (`Precompute cancelled: the flock keyframes changed.`). Export preparation rejects a frame whose audio input changed while awaiting checkpoints or GPU completion, compared against the audio identity captured when preparation began.

### Rendering

Opaque branches draw with depth writes after voxels; additive/alpha branches draw after transparent planes, depth-tested against everything opaque. No per-particle CPU copies.

- Points and glyph quads in screen or world size with distance fade. **Screen** sizes use a 1080p reference. Small round sprites use one triangle; square sprites and larger points keep quads.
- Opaque screen points up to two physical pixels wide use compute rasterization: full-precision depth and a deterministic point-identity pass pick each pixel's winner, and a fullscreen resolve shades it and writes the shared scene depth. Alpha/additive, world-sized and larger points use the triangle path; a bounded scratch budget falls back to it when device limits cannot hold the pixel buffers. Point cache and raster dispatch are two-dimensional, also above 16.7 million points where buffer limits allow.
- Sub-particles: on grid emitters they are placed bilinearly between a particle and its right, lower and diagonal neighbours; other emitters scatter them within Sub-particle Spread. The scene target limits them to about 1.5 points per pixel (1 048 576 particles requesting eight draw three at 1080p and eight at 4K).
- Instanced meshes are oriented along velocity with phase-shifted swimming deformation. Imported OBJ/FBX/glTF/GLB models are flattened, centred, scaled to the procedural body length and decimated above 20 000 triangles (no skeletal animation).
- Screen-space line quads with near-plane clipping draw links, vectors, curves and wire-cube glyphs. Neighbour links are rebuilt from the simulation's spatial index, capped per particle and globally, deduplicated and faded by distance; link distance is limited to twice the simulation neighbourhood (reported, never by changing the simulation). Trails are Catmull-Rom ribbons over stable identity subsets with taper, tail fade and breaks at rebirths or wraps.
- Image colour mode samples the Pigment Image at each particle's birth coordinate; grid emitters map one pixel per particle (row-major, top row first).
- **Room light and shadows.** Each lit flock clip renders points and instances into a 2048² orthographic shadow map framed around the room (or the emitters). Point shadows use only the simulated parent particles, with a footprint widened by the requested sub-particle count, independent of preview LOD; footprints up to eight shadow texels use compute, larger ones and instances the triangle path, sharing one shadow depth attachment. Lit points are sphere impostors with 3×3 PCF.
- **Soft sprites** (Softness, Opacity Variance, Motion Blur along projected simulation velocity, no camera motion) are Raster-only; path-traced points are physical spheres. Custom blend modes isolate the depth-tested particle layer and use the shared blend functions; Normal at full opacity keeps the direct path. Custom-composited point layers stay raster overlays under path tracing, so the layer is not rendered twice.
- The Wind operator shares its directional-force contract and CPU/WGSL calculation with Face Cables (`src/services/operators/wind.ts`).

### APIC fluid

- Each particle stores a packed 3×3 velocity-gradient matrix (36 extra bytes). After forces and advection, the GPU transfers velocity plus the affine term to a staggered MAC grid with fixed-point atomics (order independent, so resimulation stays deterministic), marks fluid cells, solves pressure with MGPCG, projects and transfers back with trilinear interpolation and its gradient plus a position correction. Domain walls are solid; two extrapolation layers fill missing face velocities, including corners with zero weight but nonzero derivative; at truncated walls the gradient differentiates normalized weights.
- Pressure Iterations is the CG maximum; updates stop at a relative residual of 1e-5 or an absolute one of 1e-6. The symmetric V-cycle uses Galerkin aggregates, two damped-Jacobi sweeps before and after coarse correction and 16 coarse sweeps, with solid-wall and air boundaries, odd grid sizes and thin regions. CPU and GPU use the same solver; changing the solver version invalidates older checkpoints. A FLIP Ratio parameter in a saved fluid node loads as APIC.
- Separation reads one particle snapshot, is bounded and leaves velocity unchanged; dense neighbourhoods use a stable sample of at most 64 candidates; Separation 0 skips the extra passes. Position Jitter is keyed by identity, generation and absolute step and scales with the square root of the timestep.
- Stable spatial order: both interpolation states are refreshed every four steps with a GPU cell-key radix sort; forward and inverse identity maps preserve spawning, pigment UVs, sub-particle neighbours, boid rules, links and trails. Checkpoints and samples keep canonical identity order.
- P2G workgroups combine fixed-point face contributions in 1024 slots (12 KiB, within the 16 KiB default) before global atomics; slots are claimed with `atomicMin` in a separate phase, so the result is bit-identical to `fluidP2G`. Fixed-point scales are chosen per face from local counts and conservative velocity bounds, so dense piles keep signed sums without int32 wraparound.
- No flock compute shader uses `atomicCompareExchangeWeak` or exceeds the default workgroup limits: Safari's Metal compiler rejects a compare-exchange hash table in this pass. `tests/unit/flockWgslPortability.test.ts` enforces it.
- The grid is capped at 256 cells per axis and about 2 million cells; there is no particle collision. Fluid submissions scale their step count down with capacity, and preview waits for the previous submission before queuing more, so a slow GPU leaves the preview behind the playhead while export computes every step.
- Boid hash/sort buffers are sized for the population only when a boid-rules node or a neighbour-link branch consumes them; other graphs keep 32-byte placeholders. Simulation, boid passes, trails and links use two-dimensional dispatch, each shader deriving its linear index from the dispatched row width.
- The fluid, cell-order and separation kernels also accept a 32-byte fluid core; the editor session uses the full 64-byte format, so editor memory is unchanged.

### Worker render host

The editor renders flock on the main thread. `?renderHost=worker-gpu-only` (development only, ignored in production) opts into the strict worker host for that page load; the host is chosen before preview canvases acquire a context.

- The worker frame stack accepts a versioned native-scene payload for Flock, primitive meshes and point, panel and constant-colour lights; environment-map lights are rejected until their resource path exists. Other 3D layer kinds, scene effectors and gizmos are not supported there.
- Its target owns persistent scene and simulation state per composition occurrence, waits for the requested source step and composites with the exact-frame/export path. Camera matrices, graphs, keyframes and clocks are bounded plain data.
- Pigment images and instance models arrive as runtime media URLs, cached per device and released when inactive; images share the 2048-pixel decode limit. A missing resource fails the exact frame instead of using a placeholder. Audio graphs transport references to the loudness analysis with occurrence-local placements.
- Preview catch-up runs in batches of at most four steps, yielding at the GPU completion fence; intermediate catch-up keeps at most two simulation command buffers in flight. If catch-up misses the frame deadline, the worker reports its completed steps; a newer seek suppresses the old request, and errors without progress stop instead of retrying.
- Precompute, Cancel and Clear cache route to the worker's simulation owner (four-step submissions, progress polled every 250 ms, IndexedDB in the worker). Particle sampling does not.

### AI tools

| Tool | Policy |
|---|---|
| `listFlockOperators`, `getFlockClip` | read-only |
| `createFlockClip`, `applyFlockPreset`, `addFlockNode`, `updateFlockNode`, `removeFlockNodes`, `connectFlockPorts`, `disconnectFlockEdge` | medium, undoable |
| `exposeFlockParam`, `unexposeFlockParam` | low, undoable |
| `scheduleFlockPrecompute`, `cancelFlockPrecompute` | low (runtime job, no undo) |
| `sampleFlockParticles` | read-only, bridge/console only |

`addEffect` with `effectType: "flocking"` adds a swarm to an existing clip; every flock tool accepts any clip with a Flocking effect. Graph edits are planned on a copy and committed atomically, so an invalid wiring or parameter leaves the definition unchanged. `addKeyframe` accepts `sourceTime` for `flock.node.*` properties, and keyframe results report `timeBasis: 'source'` with the clip-local time. `addFlockNode` can wire the new node in the same step.

## Tests

- `tests/unit/flock*.test.ts`, `tests/unit/FlockTab.test.tsx`, `tests/unit/FlockGuidanceOverlay.test.tsx` and `tests/unit/FlockNodeParameters.test.tsx` cover the compiler, CPU solver, fluid and pressure, time mapping, keyframe display, pipeline gates, checkpoints and precompute, lighting, point rendering, presets and the card.
- `flockWgslPortability.test.ts` guards the shaders against non-portable constructs; `workerFlockStatus.test.ts` covers the worker status path; `aiToolFlock.test.ts` the AI tools.

## Debugging

- **Card.** *Simulation status* shows state, host, alive/simulated/requested particles, steps against the target step, saturated neighbour cells, GPU memory, phase timings and cache coverage. Node-scoped diagnostics are listed under **Diagnostics**.
- **`getStats().flockGpu`** reports the scene viewport, requested and drawn children, simulated particles and shadow point counts, labelled `source: worker` or `source: main`. With `timestamp-query` it adds GPU milliseconds for simulation, P2G, pressure, G2P, point caches, shadows and main passes, plus `fluidSort`, `order-keys`, `order-reorder`, `order-updateMapping`, `clearPixels`, `pointDepth`, `pointWinner` and `shadowDepth`. Each sample has pass counts, `spanMs`, `gapMs`, completion time and a `truncated` flag; batch totals must be divided by their pass counts. Readback uses three bounded slots and skips busy ones; `computePoints` is the number routed through compute.
- **Worker status.** Render-host `flockStatus.frameTiming` splits frame age, resource setup, simulation preparation, encoding and submission wait (wall clock); `flockStatus.preparation` adds step and `prepareCalls` counts, `encodeMs`, `waitMs` and `deferredSteps`. A missing worker snapshot never substitutes stale main measurements.
- **Particles.** `sampleFlockParticles` reads existing particle samples without starting another simulation.

### Reference measurement

AMD Radeon RDNA3 discrete GPU, Chrome 152, 1920×1080 scene target, Free Swarm graph (flock rules, turbulence, contain boundary, soft points), uniform sphere, 60 Hz, 60 consecutive steps including GPU completion:

| Population | GPU memory | Step cost |
|---|---|---|
| 10 000 | 2.5 MB | ~1 ms |
| 50 000 | 11.7 MB | ~8 ms |
| 100 000 | 23.3 MB | ~21.5 ms |

The spatial index (hash, bitonic sort, cell ranges) dominates at high counts and is skipped on steps without flock rules. Real time on this hardware: about 40 000 particles at 60 Hz, about 100 000 at 30 Hz. Integrated and mobile GPUs are not measured. A worker check on 262 144 fluid particles cut the isolated separation pass from about 10.1 to 2.7 ms on the tested AMD device with bit-identical state; a pass measurement, not an FPS guarantee.

Not implemented: visual density amplification, mesh/SDF obstacles, formations and cross-clip interactions, skeletal or animated instances, refraction, a particle expression language.
