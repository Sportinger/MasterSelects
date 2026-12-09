[Back to 3D layers](./3D-Layers.md)

# Gaussian splats: inside

For developers and agents. User docs: [3D layers](./3D-Layers.md), [Pictures, models and text in 3D](./3D-Objects.md), [Camera and lights](./3D-Camera-Lights.md) and [Gaussian splats](./Gaussian-Splats.md). Scene, objects, camera and export: [3D internals](./3D-Internals.md).

## Splat Exploration nodes

Add **Splat Exploration** to a Gaussian splat clip, then open its group in Nodes.
It is a normal effect with an editable operator graph. Its four branches share the
source coordinates, clip transform and active scene camera:

- Original: size clamp → camera proximity fade → Gaussian Surface.
- Rays: selection → anisotropic scale → animated rotation noise → color/alpha → Gaussian Surface.
- Particles: selection → size clamp → particle simulation → camera fade → Gaussian Surface.
  Shared Turbulence Force, Gravity and Drag nodes connect separately to the simulation.
  Disconnected forces contribute nothing; bypassing them also removes their contribution.
- Mesh: Splats to Mesh → Mesh, with a separately connected Wireframe Material.

The right-click menu's **Node Groups** offers the versioned compositions **Cleanup**, **Rays**
and **Mesh Overlay** (Output & Render) and **Particle System** (Particles). Each has typed public ports and an expandable body.
Instances share definitions; editing an interior detaches only that instance into a
local group. Existing bound flat recipes are organized without changing their controls.
The effect opens with Original Splats, Rays, Particles and Mesh Overlay groups; Open
Nodes expands the effect. Gravity and Drag use the same operators as cable physics.

Merge Splat Branches combines these into the clip transform and scene output.
Attribute nodes pass their input through when bypassed; surface/mesh nodes mute their branch.
Shared Number, Oscillator and scalar math nodes can drive numeric splat parameters.
Effect parameters remain keyframeable through the common effect inspector; mesh reconstruction
settings are deliberately not animated. Time-dependent nodes use clip-local media time.

**Conveyor, Falloff Box, Release and Ring Bend** are small reusable splat operators that
compose into flowing "materialize / dematerialize" loops (for example a street that runs
through a fixed window, or rolls around the inside of a ring):

- **Conveyor** (`splat.conveyor`) scrolls splats along a source-local axis (0/1/2 = X/Y/Z)
  at Speed units per second and wraps them into Wrap start .. Wrap start + Wrap length.
  It is closed form, so seeking is exact; the loop repeats every Wrap length / |Speed| s.
  Downstream nodes read its loop period and flow direction. **Travel** adds a keyframeable
  distance: keyframe it with Speed 0 for slow starts and ramps without jumps, or offset it to
  place the content seam (where the scan's end meets its start) behind the camera.
- **Falloff Box** (`splat.falloff-box`) writes a per-splat release weight: 0 inside the solid
  half-size around Center, rising to 1 across Feather on each axis, with Edge jitter for a
  frayed front. A huge half-size ignores an axis; several boxes combine by maximum.
- **Release** (`splat.release`) lets weighted splats fly. It reuses the shared force nodes:
  **Turbulence** becomes a divergence-free curl field (strength, frequency), **Gravity** pulls
  toward local -Y for positive strength (like Particle Simulation; negative lifts in Y-up
  captures), **Drag** shortens flights. Flight distance varies per splat so particles stream
  in ribbons with a long tail of far flights, each splat swirls at its own scale through a
  two-octave field, and Stream with motion sweeps them along the conveyor flow (negative values drift against it). Particle size
  and Particle glow shape the particles; Fade 1 dissolves them away, Fade 0 keeps released
  splats as a scattered cloud they materialize from. **Cycle** 1 turns release into a round trip:
  the amount follows each splat's progress through the gap between leaving and re-entering the
  conveyor window (0 at both edges, maximal halfway), so splats that fly off on the exit side
  drift through space and land back on their own places on the entry side. Lateral falloff
  still frays the sides. **Linger** reshapes the trip: fly out fast, hold far out while drifting
  with the gap, then come back slowly at first and faster and faster until the splat snaps into
  place. In Cycle the trip begins Feather before the window's exit edge, so the strip dissolves
  over a long stretch while the entry stays crisp; **Dissolve spread** gives every splat its own
  departure time along that stretch. **Quality** sets the curl path steps per splat and frame:
  2-3 keep camera fly-throughs fluid in the preview, 10 is the export default. **Particle density**
  keeps only a seeded share of released splats as particles; the rest fade out while leaving.
  Splats at alpha <= 1/255 are skipped by the visibility cull (they were invisible anyway), so a
  dense strip with a sparse particle cloud costs little sorting and drawing. Moving splat graphs
  (conveyor, release, particles, position noise) now use the visibility cull in the interactive
  preview as well; its draw count lags one frame behind the GPU counter, which is invisible for
  continuous motion. Precise frames (export) still sort and draw every splat. Pair it with a closed Ring Bend; an open ring warns, because splats
  would jump across the gap at the wrap seam. The curl field circles exactly once per
  conveyor loop, so the animation stays seamless.
- **Ring Bend** (`splat.ring-bend`) rolls a strip along X or Z onto the inside of a ring whose
  center lies Radius from Ground height along local Y (negative Radius for Y-down captures).
  |Radius| = Wrap length / 2pi closes a full ring; put the wrap seam inside the released zone.
  **Bend** (0..1, keyframeable) scales the curvature, so a flat strip curls into the ring smoothly
  while the point at Center stays in place. Content higher than the ring center would fold
  through the axis; it fades out within 35 % of the radius of the axis instead, so skies and
  tall surroundings disappear gracefully as the world curls.
  **Keep released outside** lets splats released by an upstream Release move only outward from
  their place and pushes them behind the ring surface while they leave, so flights never crowd
  the view from inside the ring; settled splats keep their place.

All four move splat centers, so they force GPU depth sorting and end source-crop compaction
like particles. The `SplatGraph` logger warns once per setting when a Release has no upstream
Falloff Box, a Ring Bend uses axis Y, or a Falloff Box window along the conveyor axis reaches
the wrap seam or lies outside the wrap range.

Radii are **linear local units**, not the logarithmic scales in some training PLY files.
**Sphere Crop** is a reusable splat operator with Center X/Y/Z, Radius and Soft edge.
It hides splat centers outside a source-local sphere without deleting source data;
the optional soft edge fades inward from the radius. Bypass restores the input.
Place it before a branch split to share the crop, before simulation to restrict emitters,
or after simulation to keep moving particles inside the sphere. Crops before position
noise or particle simulation compact the sampled source IDs in a bounded runtime cache.
Downstream attribute compute, sorting and drawing process only retained IDs; unchanged
crops reuse the cache. Source files and particle seeds remain intact. Crop edits rescan
the selected source points. Crops after motion (or legacy source effectors) currently
retain the opacity-mask path because their positions change each frame.
Connect its output to Mesh Overlay (or Splats
to Mesh) to reconstruct from the cropped splats as well. Multiple crops intersect;
their soft edges weight the reconstruction density. Crop edits invalidate the mesh
cache, so animating a mesh crop also incurs CPU reconstruction work.
Selection and Gaussian Surface budgets compact the GPU workload before simulation:
the starting graph keeps all original splats, at most 16,384 rays and 8,192 particles.
Color and depth passes reuse the same evaluated particle attributes. Large original scans
still incur their normal rendering cost; the budget on each Gaussian Surface is editable.

Particles replay the current seeded lifetime with fixed 1/30-second integration steps
and a final fractional step, making seeking deterministic. This is bounded lifetime
simulation, without collisions or particle-to-particle interactions.
The Splats to Mesh node computes and caches its geometry on the CPU when first used
or when reconstruction settings change. The mesh is a density-isosurface approximation sampled from at most 32,768 source
splats on a 12–64-cell grid. It renders as wireframe, retains source coordinates, and is
not a replacement for a photogrammetry mesh. Reconstruction accepts Splat Source
and Sphere Crop chains; other splat modifiers remain unsupported. Density kernels
can extend slightly beyond retained splat centers. Geometry remains renderer-owned.

The scene compiler limits graphs to eight rendered branches and 24 attribute operations
per branch. Invalid connected graphs report an error and mute the object. Use one Splat
Exploration scene effect per clip; when several are enabled, the last one supplies its scene.

## Gaussian Splats

Gaussian splat clips are imported through the SuperSplat-compatible `@playcanvas/splat-transform` reader path. Supported scene formats include `.ply`, `.compressed.ply`, `.splat`, `.ksplat`, `.spz`, `.sog`, `.lcc`, and zipped SOG-style `.zip` payloads. Plain point-cloud PLY files without gaussian scale properties fall back to the local point-cloud conversion path.

- Clips are created as `is3D: true`.
- The Gaussian tab exposes native renderer information together with `maxSplats`, `sortFrequency`, `splatScale`, `orientationPreset`, `nearPlane`, and `farPlane`. `splatScale` changes each gaussian's covariance without moving its center; `maxSplats` caps the rendered budget (`0` is unlimited); `sortFrequency` controls the realtime depth-order refresh cadence (`0` disables refresh); and the near/far values slice only that splat object in camera-space depth.
- Gaussian splats participate in scene cameras, object transforms, object-level effectors, preview, nested compositions, export, preload, and readiness checks through the same native shared-scene path.
- Realtime splat rendering uses a worker-backed back-to-front order buffer based on the SuperSplat/PlayCanvas sorter approach. Paused preview and Edit mode honor the configured sort cadence, and obsolete worker results are discarded when a newer object/camera transform has already requested another order. Precise export can fall back to the existing GPU sort path.
- Rendering matches SuperSplat/PlayCanvas quality choices: the 2D covariance low-pass is
  0.075 px² (PlayCanvas' 0.3 in its doubled focal units), splats are dropped only when their
  half-extent stays under about one pixel, and both the worker and the GPU sorter order splats by
  radial camera distance, so rotating the camera does not reorder splats at the screen edges.
- Splats show in the orthographic edit views (Front, Side, Top) at the same place and size as
  the planes and meshes around them: there the shader projects each splat with a constant
  Jacobian (no depth terms), both sorters order by view depth instead of radial distance, and
  the clip's Near/Far cutoffs do not apply, because they measure distance from the camera
  view's eye; the Gaussian tab says so below Near Plane and Far Plane. The edit view's own near
  and far planes still clip.
- Every view that shows a splat (the main output, each edit view, extra previews) keeps its own
  depth order, cull count and sort cadence. Before, all views shared one order per clip, so a
  view could draw the order sorted for another camera: in the 3D workspace the perspective view
  showed a garden scan's grass over its flowers. Closing a view frees its order buffers.
- View-dependent color: spherical harmonics bands 1-3 (`f_rest_*`, e.g. from `.ply`, `.sog`,
  `.spz`) are kept at load time in a compact layout (per-splat float scale plus one byte per
  coefficient, about 52 bytes per splat for all three bands) and evaluated in the vertex shader
  with the camera-to-splat direction in the scan's own space, like PlayCanvas. Splat graph
  outputs carry each output splat's source id, so sampled, cropped and moving branches keep their
  SH. Per-splat rotations applied by graph nodes (for example Ring Bend) do not rotate the SH.
  Convert with SH kept (`splat-transform` without `-H 0`) to use this. Loaders turn every scene
  into the editor's Y-up basis (Y and Z negated); SH stays in the capture basis, so the shader
  mirrors the view direction back before evaluating it.
- **Streamed LOD packages** (`*.lod.zip`, SuperSplat-style level of detail): build one from a
  large PLY with `node scripts/build-splat-lod.mjs <in.ply> <out.lod.zip> [--levels 5] [--leaf
  65536]` (needs `splat-transform` 3.x, e.g. `SPLAT_TRANSFORM=path/to/splat-transform`). It
  decimates to 100/50/25/12.5/6.25 %, partitions the full level into a kd-tree of leaves and
  stores raw chunks per leaf and level (with SH) in an uncompressed zip with a PlayCanvas-style
  `lod-meta.json`. The renderer loads the coarsest level of every leaf first (the scene is
  drawable after a few hundred ms), then streams finer chunks straight from the file with
  `Blob.slice`, nearest leaves first, three at a time, into a fixed GPU page pool. Levels follow
  PlayCanvas' rule (level k covers distances 3^(k-1)..3^k of a global scale, leaves behind the
  camera count five times farther) and the scale is searched so the splat budget (Gaussian tab
  `maxSplats`, `0` = 4 million like SuperSplat) is filled without being exceeded. Distances use
  the leaf centers after the Conveyor wrap and Ring Bend of the clip's splat graph, so detail
  follows content to where it is drawn. A leaf keeps its old level until the new chunk is
  uploaded; under pool pressure a leaf moving away drops to a resident coarser level so its
  chunk can be evicted (least recently used; the coarsest level stays pinned). Thumbnails,
  bounds and other whole-asset consumers see the coarsest level. `.lod.zip` gets the same
  default orientation as PLY. Every preview chooses its own levels for its own camera and keeps
  its own draw list (`SplatLodScene.prepare(..., viewKey)`, the same view key as the per-view
  depth order): the Front, Side and Top edit views and the camera view share the loaded chunks,
  but none draws another view's choice. Before, all views shared one list, so views encoded before
  one submit all drew the last view's levels, and paused views kept re-choosing each other's.
  A chunk any view draws is never evicted; closing a view frees its list. Diagnostics:
  `Logger.enable('SplatLod')` logs each new draw list (view, splats, leaves per level, resident
  chunks, free pages); clamped pools, overflowing budgets, full pools and failed chunk reads are
  warnings.
- Sequence splats follow the same shared runtime contract and preload nearby frames without replacing foreground playback with repeated loading overlays.
- PLY/splat sequences imported into an open project are copied to `Raw/<sequence-name>/` using the original frame names; existing same-size frame files are reused instead of written again.
- Imported splats and numbered splat sequences store media-panel stats: container label, file size, per-frame splat count, and total sequence splat count.
- The Transform tab exposes normal object transforms for gaussian splats. Scene navigation lives on camera clips.
- Edit-mode gizmo motion previews transforms transiently and commits the clip/history change once at drag end, avoiding a full durable-store/render rebuild for every pointer event.
- Large gaussian splats show viewport loading progress during project restore, URL fetch, parser work, normalization, and GPU upload. Parsing and normalization run in a module worker when available so the editor UI remains interactive.

## Splat Effectors

Splat effector clips are timeline clips that affect scene-driven 3D objects. Native gaussian splats deform directly; imported models, primitive meshes, and 3D text receive object-level motion.

- Modes: `repel`, `attract`, `swirl`, and `noise`
- Controls: strength, falloff, speed, and seed
- Transform scale acts as the effector radius
- They do not render visible content on their own
- 3D planes are excluded

## Splat budgets and bypass

Splat branch groups expose a **Bypass** control in both compact and expanded views.
It mutes the branch's Gaussian Surface or Mesh output, so upstream particle work is
not dispatched. Individual scene nodes (including Mesh, Wireframe Material, Clip
Transform and 3D render) use their displayed bypass behavior. Unchanged scene
parameters reuse the compiled plan. Render budgets apply before attribute compute;
reduced budgets sample across the entire source rather than retaining a file prefix,
which can omit the visible surface of an ordered scan. Remapped branches use GPU
depth sorting only when positions move or precise output is requested. Static sampled
and cropped branches retain independent worker ordering for their actual output IDs.
Changing color, radius or rotation does not force per-frame GPU depth sorting.
Lower **Original Splats → Gaussian Surface → Splat budget** to reduce full-scan work;
0 retains every source splat. This is an effect setting and also affects export.
