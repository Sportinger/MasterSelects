[Back to Nodes](./Node-Workspace.md)

# Curve graphs: inside

For developers and agents. User docs: [Weave](./effects/weave.md) and the built-in Weave graphs in [Weave](./Weave.md).

The **Weave** effect owns an operator graph with domain `geometry`. Curves flow between general curve nodes, and every number or vector input of a modifier is evaluated once per curve point, the way image math is evaluated once per pixel. This page covers the curve nodes, the two simulations (cloth and rods) and how strands are drawn. The node inventory is in the [Node Catalog](./Node-Catalog.md).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 260" role="img" aria-labelledby="ncv-diagram-title">
<title id="ncv-diagram-title">The default Weave graph: Weave Pattern, Set Position, Thread Along, Yarn Profile, Flyaways, Fiber Material, Surface Bind, Strand Render and Output in a chain; Wind and Turbulence feed Cloth Sheet, which feeds Surface Bind</title>
<defs><marker id="ncv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="124" height="44" rx="4"/><text x="20" y="47">Weave Pattern</text>
<rect class="docs-diagram-clip" x="154" y="20" width="124" height="44" rx="4"/><text x="164" y="47">Set Position</text>
<rect class="docs-diagram-clip" x="298" y="20" width="124" height="44" rx="4"/><text x="308" y="47">Thread Along</text>
<rect class="docs-diagram-clip" x="442" y="20" width="124" height="44" rx="4"/><text x="452" y="47">Yarn Profile</text>
<rect class="docs-diagram-clip" x="586" y="20" width="124" height="44" rx="4"/><text x="596" y="47">Flyaways</text>
<rect class="docs-diagram-clip" x="154" y="110" width="124" height="44" rx="4"/><text x="164" y="137">Fiber Material</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="298" y="110" width="124" height="44" rx="4"/><text x="308" y="137">Surface Bind</text>
<rect class="docs-diagram-clip" x="442" y="110" width="124" height="44" rx="4"/><text x="452" y="137">Strand Render</text>
<rect class="docs-diagram-clip" x="586" y="110" width="124" height="44" rx="4"/><text x="596" y="137">Output</text>
<rect class="docs-diagram-clip" x="154" y="200" width="124" height="44" rx="4"/><text x="164" y="227">Forces</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="298" y="200" width="124" height="44" rx="4"/><text x="308" y="227">Cloth Sheet</text>
<path d="M134 42 L152 42" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M278 42 L296 42" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M422 42 L440 42" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M566 42 L584 42" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M648 64 L648 86 L216 86 L216 108" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M278 132 L296 132" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M422 132 L440 132" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M566 132 L584 132" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M278 222 L296 222" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
<path d="M360 200 L360 156" stroke="currentColor" fill="none" marker-end="url(#ncv-arrow)"/>
</svg>
<figcaption>The curves chain of a new Weave. Reveal, Handmade and Weave In feed fields and progress into it from the side.</figcaption>
</figure>

- **One pointwise table.** Both the image and the curve executor lower the registered Math, Vector and Convert operators through `src/services/operators/fields/`, so a Multiply or Sine node is one node in every graph.
- **A program, not handles.** The effect compiles its graph into a geometry program of plain data, sampled at the frame time. The layer carries that program; the renderer evaluates the curves on its own thread (the main thread, or the Worker render host when `flags.workerFirstRenderHost` is on), caches them until the program changes and expands every segment into a camera-facing ribbon in the vertex shader.
- **Folding.** Scalar operations on constants are folded while lowering, and unused instructions are dropped. A settled clock, such as capped weave progress, therefore compiles to the same program every frame, and time-independent curves stay cached. Curves before the first Surface Bind are cached per stage, and per-point field expressions whose inputs did not change are reused, so a new frame only advances the cloth.
- **Axes.** Curve graphs are authored Y-up: +Y is the top edge and against gravity, +Z faces the viewer, the same axes as the shared 3D scene.

## Key files

| File | Role |
|---|---|
| `src/services/operators/geometry/curveOperators.ts` | Curve nodes, Yarn Profile, Flyaways, Strand Render |
| `src/services/operators/geometry/weaveOperators.ts` | Weave Pattern |
| `src/services/operators/geometry/weaveGraph.ts` | Default Weave graph, `createWaveStrandsGraph` |
| `src/services/operators/geometry/geometryProgram.ts` | Graph to program, folding |
| `src/services/operators/geometry/geometryEvaluation.ts` | CPU evaluation of a program |
| `src/services/operators/geometry/clothOperators.ts` | Cloth Sheet, Surface Bind |
| `src/services/operators/geometry/clothSolver.ts` | Cloth XPBD solver, checkpoints |
| `src/services/operators/geometry/rodOperators.ts`, `rodSolver.ts` | Rod Simulation |
| `src/services/operators/geometry/threadAlong.ts` | Thread Along |
| `src/services/operators/geometry/knotCurves.ts`, `knitCurves.ts`, `extendCurves.ts` | Knot, Celtic Knot, Knit, Extend |
| `src/engine/native3d/passes/StrandPass.ts` | Strand drawing |
| `src/engine/native3d/passes/strandRaster/StrandComputeRaster.ts` | Analytic antialiasing |
| `src/engine/native3d/passes/strandShadowMaps.ts` | Deep opacity shadows |
| `src/engine/native3d/rods/RodGpuSimulation.ts` | Rods on the GPU |

## Contracts and invariants

### Curve graphs (Weave)

| Node | Contract |
|---|---|
| Curve Line | Points, Length, Axis → one centred curve |
| Strand Array | Curves → curves repeated Count times along Axis |
| Set Position | Curves + optional Position or Offset per point → curves |
| Position, Curve Info | Per-point position, Curve Param (0 to 1), point and strand index, counts |
| Clip Time | Seconds of the host clip's source time, 0 at its start, continuing across splits |
| Yarn Profile | Curves (+ Radius Scale per point) → plies and fibers twisted along the curve |
| Flyaways | Curves → stray fibers of the Yarn Profile: loops and free ends |
| Fiber Material | Curves → curves with a fiber material for Strand Render |
| Cloth Sheet | Forces + Drag → a simulated cloth grid |
| Surface Bind | Curves + Cloth → curves placed on the cloth |
| Extend | Curves → every curve continued straight beyond both ends |
| Rod Simulation | Curves + Forces + Drag → elastic rods with contact |
| Weave Pattern | Draft, warp and weft counts, size, crimp → interlaced curves |
| Knot, Celtic Knot | Closed knot curves, Celtic plait loops |
| Knit, Knit Sphere | Weft-knit rows; closed rings with moving loops |
| Thread Along | Curves (+ Progress per point) → threads pulled in behind a tip |
| Strand Render | Curves → thin lit ribbons in the shared 3D scene |

- **Add and Multiply** read 0 and 1 through an unconnected operand in curve graphs, so a bypassed field group that feeds one leaves the other factor unchanged.
- **Field nodes** are general per-element operators; *Time* reads the composition clock as in image graphs, *Clip Time* the host clip's source time. Value nodes use literals and can be exposed to the Effects tab like image Value nodes ([Exposing Value nodes](./Node-Agent-Tools.md#exposing-value-nodes)). `createWaveStrandsGraph` builds an alternating wave from Value, Multiply, Sine, Fraction and Add only.
- **Previews.** Curve ports show a CPU wireframe preview with curve and point counts; the Cloth Sheet preview shows the simulated grid.
- **Group bypass.** A geometry group is bypassed from its **Byp** header button or its Effects tab section. A curves output passes the group's incoming curves through (bypassing *Yarn* draws the bare woven curves). A field output without a unique incoming source of its type is disconnected, and its consumer falls back to its default. Bypass changes only the compiled view; wiring, values and keyframes stay.

### The default Weave graph

A new Weave runs Weave Pattern → Set Position (*Handmade*) → Thread Along → Yarn Profile → Flyaways → Fiber Material → Surface Bind → Strand Render → Output, with a *Wind Cloth* group (Wind and Turbulence into a 40 × 24 Cloth Sheet pinned at all corners, turned 32°, and the Surface Bind it feeds). Saved Weaves keep their stored graph and look. Weave Pattern is the only weave-specific node; the groups are built from general nodes:

- **Reveal by Shape.** Shape Distance (sphere, cube or plane) plus fractal lattice Noise feed a three-key Ramp whose front key swells the yarns before they settle. **Reveal** (0 to 1) is exposed to the Effects tab.
- **Weave In.** Progress is Clip Time × **Weave Speed** (1 = four seconds), capped at 1 by Min, into Thread Along's Progress. Bypassing the group shows the finished weave from the first frame.
- **Handmade.** A Noise of (Curve Param × 3, strand key) moves each thread across itself, a Noise of the strand key scales its crimp, and a Ramp of a third Noise adds slubs to the radius scale. **Irregularity** (1 = default look, 0 = machine-perfect) scales all three.
- **Wind Cloth.** Holds the sheet like a sail; bypassing it leaves the weave flat.

### Yarn, flyaways and threading

- **Weave Pattern** drafts plain, twill 2/2 and 2/1, satin 5 and basket weaves. Crimp is analytic: cosine transitions between crossings, with the draft deciding which thread lies in front.
- **Yarn Profile** circles plies around the curve and fibers around each ply, both angles driven by arc length along rotation-minimizing frames, so radius changes never spin the twist. Radius Scale is a per-point field: 0 thins the fibers to nothing, above 1 swells them.
- **Flyaways** add stray fibers at render time, with no extra geometry. Every curve cell holds one hashed window per flyaway channel; inside it one fiber leaves the outer ring and rises Lift yarn radii. A loop returns, a Free Ends share stops at the peak, and Density counts flyaways per unit of curve length. They follow Radius Scale and need a Yarn Profile.
- **Thread Along** moves a tip from the start to four lift lengths past the end. Behind it the thread rises **Lift** along +Z and settles as lift · e^(−Settle·x) · cos(πx/2), x in lift lengths behind the tip. Ahead of the tip the thread is hidden through its radius scale, or with **Ahead: Trail** runs straight from the lifted tip in the **Trail** direction, keeping its length (evaluated on the CPU). **Stagger** spreads the starts in curve order: warps first, then wefts row by row.

### Knots and knits

- **Knot** draws trefoil, figure-eight, the reef knot (an alternating six-crossing diagram of two ropes, both ends of each rope on one side) and (P, Q) torus knots.
- **Celtic Knot** traces 45° billiard paths over a lattice of `2·Columns` × `2·Rows` half cells. Crossings sit on interior points with an odd coordinate sum and, like a plain weave, the rising thread lies on top at even x, so over and under alternate along every thread, border loops included.
- **Knit** follows the stockinette path x = (t + Lean·sin 2t)·Width/2π, y = Height·cos t, z = Depth·cos 2t per stitch. Below twice the loop height of row spacing, each head lies in front of the legs of the row above and behind its sinker loops.
- **Extend** adds Points per End straight points along the second-order end tangent 3·p0 − 4·p1 + p2, so a curve that ends on a turning point (a knit loop head) continues level.

### Cloth Sheet and Surface Bind

- **Grid.** Columns and Rows are 2 to 128 each (default 40 × 27), and **Pin** keeps an edge or corners in place (None, Top edge, Left edge, Top corners, All corners; default Top edge).
- **Solver.** XPBD on a regular grid in double precision: a fixed number of substeps per step, one pass per substep, stretch, shear and bend links. Stretch and shear links barely resist compression, so the fabric buckles instead of chattering.
- **Forces** are the shared Wind, Gravity, Turbulence and Drag nodes of cables and particles. Wind acts as air speed with strong air drag, so the cloth follows gusts smoothly. The cloth reads these nodes' parameter values; wiring into their inputs is rejected, not ignored.
- **Turn** (−180° to 180°, default 0) turns the finished grid about its upright axis after the simulation, so the motion is the same at every angle. Graphs saved before Turn read 0.
- **Clock.** The source time of the host clip, as with Flock: split and trimmed clips continue the motion. Speed keyframes are not followed. 60 fixed steps per second; **Pre-roll** (default 2 s) starts before the clip. Double-precision states are checkpointed every half second, so scrubbing resumes from the nearest checkpoint and every path to a frame gives bit-identical positions on one device. After ten minutes of source time the sheet holds still.
- **Surface Bind** maps the flat rest sheet onto the simulated grid with Catmull-Rom interpolation and extrapolates past the edges; curve height becomes offset along the cloth normal, so crimp follows the fabric.
- **GPU path.** When Surface Bind is the last stage, the renderer binds the cached rest curves on the GPU and builds the rotation-minimizing frames there; a Thread Along with one progress for all points and the Yarn Profiles right before the bind run there too (radius fields compiled to WGSL, constants passed as data). The CPU reference (`threadAlong`, `bindToCloth`, `packStrandPoints`) serves previews and other chains.
- **Cost.** With the node's default 40 × 27 grid and 6 substeps, one second of simulation costs about 70 ms of CPU, and an animated frame of the default weave about 5 ms. The simulation runs on the CPU of the rendering thread (the main thread with the default flags; the Worker render host only when `flags.workerFirstRenderHost`, default `false`, is on), so a long jump into an unsimulated range blocks that thread while it catches up.

### Rod Simulation

- Any curves become rods of a given **Radius**, simulated with XPBD at the cloth's 60 steps per second and with the same checkpoints, on the host clip's source time. Rods have their own clock settings: **Time Scale** (−4 to 4, default 1), **Time Offset** (−600 to 600 s, default 0), **Pre-roll** (default 0.5 s) and **Substeps** (default 16). Stretch links run along each segment; bending is the vector difference of neighbouring edge directions, with compliance scaled by length so stiffness does not depend on resolution. With a straight rest shape and position-only pins, twist does not move the centre line, so rods carry no frames.
- **Contact.** Segments collide as capsules against each other and against non-neighbouring parts of their own rod. Candidates come from a hashed grid sorted by counting sort and kept as a Verlet list until a node has moved a quarter radius. Positional friction removes the sliding of each substep up to Friction × penetration. Node speed is capped at half a radius per substep, so rods do not tunnel. **Floor: Floor plane** adds a floor at **Floor Height** (default −1; off by default).
- **Pins and pull.** **Pin** holds curve starts or curve ends (the default), or the points of a Pin field above 0.5. **Pull** moves the pinned points outward along their end tangent (or a connected Pull Direction) over **Pull Time** (default 2 s) from each node's **Pull Start** (a per-point field, default 0), with **Pull Motion** eased, constant or out and back, **Pull Hold** and **Pull Pause**. It tightens knots or, with Extend tails and row-wise start times, unravels a fabric row by row.
- **Forming.** **Start: Straight** lays every open rod along its chord through its centroid with its own segment lengths. From its **Form Time** (a per-point field in source seconds) each node moves toward its place in the input during prediction, eased in over **Form Ease** and capped at a quarter radius per substep, so contacts still separate the threads while they fold.
- **Resolution.** The input curves are the rest state (rings stay closed) and the output keeps every input point; **Segment Length** (0 = one radius) only sets the rod resolution.
- **GPU.** Stretch and bend are solved colour by colour and contacts as one averaged Jacobi pass. Followed only by Yarn Profiles, the renderer runs this on the GPU (`RodGpuSimulation`, f32, deterministic per device); the CPU solver serves previews. A Rod Simulation must come before Surface Bind.

### Drawing strands

- **Layer.** Weave works on any clip: the strands are an extra 3D layer above the clip with the clip's transform, in preview, export and nested compositions, on either render host. Width is in world units and follows the layer scale; width 0 draws nothing. Visibility is decided per segment, so a thread that ends inside a segment tapers instead of stretching a sliver across the frame.
- **Antialiasing** (Strand Render, default **Hashed**). *Hashed*: a strand narrower than a pixel keeps one pixel of geometry with deterministic hashed coverage, so dense strands need no sorting and export reproduces the preview. *4x Coverage*: every fiber, without stochastic thinning, with four-sample alpha-to-coverage in a strand-only colour and depth target that starts with the scene depth, so opaque meshes in front still hide strands. Covered samples resolve once as premultiplied colour, keeping layer opacity; the resolve writes the nearest strand depth when at least two samples are covered. It costs about 32 bytes per viewport pixel, and sample masks are device-dependent, so extremely thin fibers can still lose coverage. *Analytic*: a tile compute pass projects each fiber piece, counts it per 16 × 16 tile, writes it after a prefix sum, sorts (tile, depth) keys with a stable radix sort and blends front to back with exact box-filtered coverage until 1 % transmittance remains, shading with the same function as the fragment shader; a layer over the device's buffer limits falls back to 4x Coverage.
- **Shading.** Every fiber is a round tube: wrapped Lambert on a reconstructed cylinder normal for wide fibers, Kajiya-Kay for thin ones, and two shifted Marschner/Karis highlights (white R, coloured TRT) plus forward scattering when a light is behind. Light clips light strands like native meshes, up to four direct lights; environment lights add ambient colour. Without a light clip a fixed upper-left key light applies.
- **Smooth curves and detail.** In close-ups a segment splits into up to eight Catmull-Rom pieces, depending on its pixel span. Where fibers are thinner than a pixel, only a hashed share is drawn, each with proportionally more coverage (stochastic simplification), chosen per segment and strand so fibers fade in and out one by one.
- **Self-shadowing** uses deep opacity maps from the shadowing light: a depth pass of the nearest fiber per texel, then coverage added into four layers behind it (1024², additive, deterministic); the main pass reads the opacity in front of each fragment, with the nearest depth filtered bilinearly so thin fibers do not band. Without light clips the key light casts an orthographic shadow at strength 0.8; with light clips the point or panel light brightest at the layer casts if its **Casts Shadows** is on, at its **Shadow Strength**.
- **Shadows with meshes.** Strand shadow maps render before the opaque passes. With a shadow-casting scene light, lit meshes receive the strands' deep opacity shadow, and opaque meshes drawn into an occluder depth shadow the strands (2 × 2 PCF). One strand layer passes its shadow to meshes; unlit planes receive none, and the key light alone exchanges none.
- Strands always ride on a host clip; there is no dedicated generator clip for them.

## Tests

| Test | Covers |
|---|---|
| `curveGraphModel.test.ts`, `weaveGeometryGraph.test.ts` | Curve graph model, default graph |
| `weavePatternYarn.test.ts`, `weaveFlyawaysGroups.test.ts` | Drafts, yarn, flyaways, group bypass |
| `weaveWeaveIn.test.ts`, `weaveReveal.test.ts` | Thread Along, reveal |
| `weaveKnotsThreading.test.ts`, `weaveKnit.test.ts`, `weaveKnitSphere.test.ts` | Knots and knits |
| `weaveCloth.test.ts`, `weaveMotionTurn.test.ts` | Cloth solver, checkpoints, Turn |
| `weaveRodSimulation.test.ts`, `weaveRodClock.test.ts`, `weaveRodForming.test.ts` | Rods |
| `weaveGpuChains.test.ts`, `weaveStrandRendering.test.ts` | GPU chains, drawing |
| `strandShadowLight.test.ts`, `strandLights.test.ts` | Lights and shadows |

All files are in `tests/unit/`. Run them by name, for example `npx vitest run tests/unit/weaveCloth.test.ts`.

## Debugging

- A curve port's wireframe preview shows the curve and point counts at that stage, so a chain can be followed stage by stage.
- The Cloth Sheet preview shows the simulated grid without yarns; compare it with the bound result to tell a simulation problem from a binding problem.
- A slow first frame after a long jump is the simulation catching up from the nearest checkpoint, not a render stall.
- Wiring into a force node's inputs is rejected with an error; set its parameter values instead.
