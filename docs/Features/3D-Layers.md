# 3D Layer System

MasterSelects authorable 3D content resolves through one shared scene contract.

- The native WebGPU scene is the primary runtime for 3D planes, primitive meshes, 3D text, imported OBJ/FBX/glTF/GLB models, camera clips, and native gaussian-splat scene objects.
- Gaussian splat clips render through the native WebGPU scene path and stay inside the same scene camera, object-transform, and effector contract as the rest of the 3D system.
- Native shared-scene rendering is the active 3D runtime.

## 3D Surface

| Surface | Notes |
|---|---|
| Per-layer 3D toggle | Any normal video/image layer can be switched between 2D and 3D. |
| 3D video/image planes | `clip.is3D` video and image layers render as scene planes. |
| OBJ / FBX / glTF / GLB model import | Model clips are always 3D and render as shared-scene objects. |
| Primitive mesh clips | Cube, sphere, plane, cylinder, torus, cone, and 3D text render through the native shared scene. |
| Scene camera clips | Timeline camera clips drive preview and export scene navigation. |
| Scene light clips | Point, panel, and environment lights are timeline clips that light native 3D meshes. Their shadows fall from strands and face cables; raster meshes do not cast shadows onto each other. |
| Gaussian splat clips | They render as normal shared-scene objects under the native WebGPU path. |
| Splat effector clips | They deform scene-driven splats directly and apply object-level motion to native meshes and 3D text; 3D planes are excluded. |

## Rendering Model

### Splat Exploration nodes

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

```text
[2D layers] --------------------------------> Existing WebGPU compositor
        |
        +--> [3D video/image plane source]
                   -> layer-space Analog Signal Lab (when enabled)
                   -> textured scene plane
        +--> [3D planes / meshes / text / models / splats / cameras]
                   -> Scene layer collection
                   -> Shared scene camera resolution
                   -> NativeSceneRenderer
                   -> one synthetic 3D scene texture
                   -> compositor
```

Prepared splat runtime metadata, native splat rasterization, preview, nested compositions, preload, readiness, and export converge on the same scene-layer and scene-camera contract.

## 3D Features

### Per-Layer 3D Toggle

- Any video, image or composition clip can be toggled to 3D from the Transform panel.
- 3D layers become textured planes in the common 3D scene. A composition clip's plane shows its rendered composition frame (see [Composition Planes and Source Regions](#composition-planes-and-source-regions)).
- Visual Media Panel files can be dragged directly onto an editable composition Preview with mouse or touch. The drop creates a new top video track at the playhead, fits video/image sources to the composition, marks the new clip as 3D, and selects it. Audio-only files are not accepted by the 3D Preview drop target.
- Live-input planes preserve the current camera/display aspect ratio and update their geometry after a device-orientation change. Their texture is sampled directly from the browser's native presentation video at camera cadence rather than from a periodically copied canvas.
- `Analog Signal Lab` is rendered into a dedicated per-plane source texture
  before the world transform. Its noise, ghosts, VHS errors, and CRT pattern
  therefore remain attached to the plane under perspective. The consumed
  effect is removed from the synthetic scene layer so it is not applied a
  second time in screen space. Other unsupported post-scene effects retain
  their existing behavior.
- During export, 3D video planes sample the per-frame `VideoFrame` produced by the export decoder instead of relying on the preview `HTMLVideoElement`, so animated video planes advance correctly in fast and precise exports.
- While scrubbing, 3D video planes keep their last uploaded texture if the browser video element is briefly between decoded frames, avoiding full shared-scene flicker.
- Turning 3D off resets the 3D-specific transform state back to 2D defaults.

### Composition Planes and Source Regions

A nested composition clip with `is3D` becomes a textured plane like a video
clip. Its plane samples the composition's rendered frame, keeps its alpha and is
depth sorted with the other transparent planes.

A plane can show only a region of its source: `clip.sourceRect`
(`{ x, y, width, height }`, normalized 0 to 1, origin top left; pixels divided
by the source size). It works on video, image, text, solid and composition
clips.

- **3D:** the plane takes the region's size at the source pixel density (scale 1
  means native source pixels) and samples only that region. A 960 x 1080 region
  of a 3840 x 2160 composition gives a 960 x 1080 plane. Raster preview, path
  tracing (`textureRect`) and export use the same region.
- **2D:** the region is stretched over the unchanged layer (the older behavior of
  `sourceRect`).
- The region is saved with the project and restored for composition clips.

**One render for many planes.** Planes that show the same frame of the same
composition (same id, size, frame rate and frame number) share one child render.
Eight planes that each crop one television out of one stage composition cost
one composition render per frame. `getStats().renderDispatcher.nestedScenePlanes`
reports `{ planes, rendered, shared, reused }` for the last frame.

**No render for a camera move.** A frame that only moves the scene camera (scene
navigation, the live camera override) shows the composition frames of the
previous frame again instead of rendering the child compositions
(`reused` in the stats). The render loop keeps a content epoch
(`RenderLoop.getContentEpoch`): every `requestRender`, playback, scrub or
continuous frame advances it, `requestCameraRender` does not. A plane reuses its
frame only at the epoch, composition frame and render size it was rendered at
(`NestedCompRenderer.reuseRenderedFrame`, `SceneNestedFrameEpochs`); partial
frames, export and independent preview targets always render.

**Order.** The shared scene pass submits its own command buffer, so the 3D
composition frames are rendered and submitted before it
(`sharedScene3DProcessor.preRenderNestedScenePlanes`). Inside a nested
composition, 3D sub-compositions get the same treatment in
`NestedLayerCollector`. A plane whose frame is not ready is left out of the
scene with a one-time warning; in export the frame is deferred instead.

**AI tools.**

```json
{ "tool": "setTransform", "args": { "clipId": "<comp clip>", "is3D": true, "x": 0.8, "y": 0.3, "z": 0, "scaleX": 0.25, "scaleY": 0.25, "rotationY": 8 } }
{ "tool": "setClipSourceRect", "args": { "clipId": "<comp clip>", "sourceRect": { "x": 0.25, "y": 0.5, "width": 0.25, "height": 0.5 } } }
{ "tool": "setClipSourceRect", "args": { "clipId": "<comp clip>", "sourceRect": null } }
```

`getClipDetails` returns `is3D` and `sourceRect`. `setClipSourceRect` rejects
values outside the source instead of clamping them. It is not in the
kernel-pinned hosted-agent catalog yet (`KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES`)
and sits behind the FlashBoard Chat provider cap; the dev bridge
(`/api/ai-tools`, MCP surface `devBridge`) and the Direct tool surface have it.

**Limits.**

- Masks on a cropped plane still use the plane's UVs, not the source's.
- Each composition clip keeps its own nested video elements and decoders; only
  the render is shared.
- Path tracing resamples the whole source into a 1024 x 1024 atlas layer, so a
  small region is softer there than in raster.
- Voxel, slit-scan and face-cable surfaces ignore `sourceRect`.
- No inspector control for `sourceRect` yet.

### Projector

A video, image or composition clip with the **Projector** effect and 3D switched on is a projector: its picture lights
every model clip that carries baked light paths (glTF extension `MASTERSELECTS_projection`). The clip itself is not
drawn as a plane. Without such a model, or outside the projector clip, models keep their normal shading.

- The bake stores where each projector pixel lands after refraction, reflection and tint, not a finished picture, so any
  video works. Each frame the picture is splatted along these paths into a light map, divided by the same splat of plain
  white and multiplied by a clean white-light bake. Bounced light comes from a coarse grid of picture regions per vertex.
- Brightness, Gauze (the share of the picture a veil at the glass holds), Fit, Size and Move change live. The projector
  position, the glass and the room are part of the bake.
- **Projector track:** right-click a video track and choose **Use as Projector**. Everything on the track (video, image,
  text, 3D text, meshes, compositions) is composed into one picture in the projector's format and projected; the clips need
  neither the effect nor 3D. 3D clips on the track are seen by a default camera, not by the timeline's cameras. The same
  menu holds Brightness, Gauze, Room light, Room light in gaps and Exposure. Where the track has no clip, the projector is
  dark and the room light fades up within half a second. A clip with its own Projector effect keeps that effect's settings.
- **Room light** is the baked bounced light of a white picture without the colour of the glass: soft and occluded, but not
  the light of the room's real windows and lamps.
- Specular highlights in the glass and on polished floors are not drawn. The first projector in the scene lights the models.
- Code: `projectorTrack/projectorTrackLayers.ts`, `ProjectorLightPass.ts`, `ProjectorLight.wgsl`, `projector/projectionAsset.ts`; GPU check page
  `tests/browser/projector-light-check.html` (about 5 ms per 720p frame with 2.2 million paths on an RTX 5080 laptop GPU).

### 3D Model Import

- Supported import formats are `.obj`, `.fbx`, `.gltf`, and `.glb`.
- Model clips are automatically marked `is3D: true` and cannot be switched back to 2D.
- Models are auto-centered and normalized to fit the viewport.
- ASCII and binary FBX mesh geometry, UVs, and per-model translation/scale are parsed into the native model runtime; animation, rigs, and materials remain out of scope for this loader. Binary FBX supports both 32-bit and 64-bit record formats (FBX version 7500+) including zlib-compressed attribute arrays.
- FBX model clips with multiple parsed meshes expose a Transform-tab mesh selector for `All Meshes` or one mesh primitive; solo meshes render centered on their own bounds so the clip transform acts from that mesh's local center.
- OBJ imports parse `vt`, `usemtl`, MTL `Kd`, and MTL `map_Kd` base-color textures. Relative sidecar `.mtl`, `.bin`, and texture URLs resolve for normal web URLs and native-helper local file references.
- glTF / GLB base color textures are loaded from data URIs, external image URIs, or embedded bufferViews when `baseColorTexture` and `TEXCOORD_0` are present.
- Textured glTF / GLB materials render unlit in the native pass, matching scan/photogrammetry assets better than the simple fallback directional light.
- The CLIP 3D tab exposes imported-model material controls: base color override, embedded texture enable/disable, lit/unlit/asset shading mode, and UV scale/offset.
- The material settings live in the clip's source (`clip.source.modelMaterialSettings`). A clip update that names them at the top level (`updateClip(id, { modelMaterialSettings })`) is moved into the source and logged, the same for camera, light and other source-owned 3D settings.
- GLB sequences normalize every frame against the first renderable frame's bounds and preload nearby playback frames; during playback, the main preview and independent edit-camera previews hold the last renderable frame while the next frame loads, avoiding center/scale jumps and black flicker.
- GLB sequences imported into an open project are copied to `Raw/<sequence-name>/` using the original frame names; existing same-size frame files are reused instead of written again.
- Untextured models use ambient plus directional fallback lighting.
- The Transform panel exposes a wireframe debug toggle for model clips.
- Imported models use a native runtime/cache path.

### Primitive Meshes and 3D Text

Create primitive mesh clips and 3D text on the timeline: right-click empty space on a video track and choose `Add Layer > 3D`:

| Primitive | Geometry | Notes |
|---|---|---|
| Cube | `BoxGeometry` | Default 0.6 x 0.6 x 0.6 |
| Sphere | `SphereGeometry` | Default radius 0.35 |
| Plane | `PlaneGeometry` | Default 0.8 x 0.8 |
| Cylinder | `CylinderGeometry` | Default radius 0.25, height 0.6 |
| Torus | `TorusGeometry` | Default radius 0.3, tube 0.1 |
| Cone | `ConeGeometry` | Default radius 0.3, height 0.6 |
| 3D Text | `text3d` mesh type | Editable text geometry with font, bevel, spacing, and scale controls |

- Mesh items live in a `Meshes` folder in the Media Panel.
- Dragging a mesh item to the timeline creates a 3D clip with `is3D: true` and `meshType`.
- All transform properties and keyframe animation are supported.
- Primitive meshes and 3D text render through the native shared scene contract.
- The Node Workspace scene graph can replace plane/source geometry with one
  **Primitive geometry** node and select Box, Sphere or Cylinder. Box is the
  default for new and older shape-less nodes. These graph-created primitives
  reuse the same native mesh topology and support the connected material's
  solid tint and opacity; source-image textures and UV transforms are not yet
  mapped onto them.

#### 3D Morph

The [3D Morph](./effects/mesh-morph.md) effect deforms the mesh of a primitive, 3D text or imported model
clip on the graphics card: target shapes, punch, stretch, twist, blob, spikes, ripples and shattering
pieces, with colour, glow and wire lines. Add it under Properties > Effects.

- Every number can be mapped to a MIDI knob or a [Live Notes](./Live-Notes.md) output: right-click its name.
- Blob, Ripple and Spin movement follows the timeline, so it holds still while playback is paused; mapped
  values still move the mesh.
- Map sound to amounts (Punch, Spikes, Shatter) or to Ripple Phase. A speed that changes live makes the
  movement jump.
- The path tracer draws the mesh without the morph. Meshes over one million triangles stay unmorphed, and
  a GLB sequence rebuilds its morph geometry for every frame.

### Preview Scene Gizmo

- Selected scene objects expose a viewport transform gizmo for Move, Rotate, and Scale.
- The Preview overlay button hides both the React hit handles and the native WebGPU gizmo pass. Right-click it to switch the gizmo, badges, grid, axes, names and light shapes one by one, see [Overlays](./Preview-Overlays.md).
- Move, Rotate, and Scale visuals are drawn by the native WebGPU scene gizmo pass from the selected object's local transform basis. The React overlay only supplies hit targets and the mode toolbar.
  - Move and Scale use larger Unreal-style colored local-axis handles with dark outlines and a white center hub. Hovering an axis brightens and thickens that native gizmo handle. Dragging the center hub moves freely in the preview plane for Move and applies proportional uniform scale for Scale.
- Rotate mode draws larger screen-space stable colored rings from the X, Y, and Z local rotation planes, so the ring orientation changes with object rotation and the scene view without the rings visually growing or shrinking. The invisible SVG hit targets are generated from the same projected 3D ring points, and hover/drag chooses the nearest ring instead of whichever SVG stroke is visually on top.
- Rotation dragging follows the selected projected local ring and applies the delta as a local-axis rotation before converting back to Euler transform values. This keeps red, green, and blue controls aligned with the visual local gizmo even after the object is already rotated.
- Double-clicking an axis resets that single component, while double-clicking the white center hub resets the active transform group.
- The W/E/R hotkeys switch between Move, Rotate, and Scale while the preview overlay is active.
- By touch, a finger drags the Move, Rotate and Scale handles without pointer lock (a finger has none, and a locked pointer reports no movement for bridged touch). In the edit view, one finger on empty scene orbits, a pinch zooms and two fingers moving together pan the scene camera.
- 3D object handles remain visible and selectable in normal preview, layer Edit mode, camera Edit mode, and camera orthographic edit views. Clicking a handle selects that clip and activates the native scene gizmo for the selected 3D object.

### Scene Camera

There are two camera concepts in the product:

- Composition camera: project-level camera settings on the composition itself.
- Camera clips: timeline clips that drive the active shared scene camera.

Camera clips expose camera settings inside the Transform tab:

- FOV with editable full-frame-equivalent focal length in millimeters
- Near plane
- Far plane
- Resolution X/Y for the camera gate aspect
- Position X/Y/Z as camera placement controls that stay independent from lens FOV/mm

The Timeline identifies scene-camera clips with a compact `3D` plus video-camera badge. Entering the factory 3D layout reuses the empty top video layer when possible and otherwise creates a new top layer so the automatic scene camera never overlaps footage.

The Transform tab becomes scene-navigation controls for the active camera clip. In FPS mode, the preview accepts WASD/QE navigation plus uncapped mouse look. Free scene navigation belongs to camera clips.

**A click into the 3D picture selects the scene camera.** In the normal preview (not
Edit mode, not the source monitor, Move tool) a press on the canvas of the edited
composition makes the active camera clip at the playhead the navigation target:
it selects the clip and sets Scene Nav on it, and the same press already orbits
(left), pans (Shift + left, middle) or looks (right). WASD/QE work right after the
click. Object badges, gizmos and controls keep their own selection; the camera
track must be visible and unlocked: lock the camera track to keep clicks, drags, the
wheel and WASD in the preview from moving the camera (`resolveCanvasClickSceneNavCamera` in
`usePreviewModeState.ts`, routing in `usePreviewMouseRouting.ts`). In such a
composition a middle drag therefore pans the camera instead of the view; the Hand
tool still pans the view.
Lens controls change the projection/FOV without rewriting camera position fields. Camera Position X/Y/Z is the real camera eye position in world space. The camera Edit view draws the timeline-camera frame from FOV/mm and Resolution X/Y, so the front frame grows for wider lenses, shrinks for tele lenses, and follows the configured gate aspect. The preview wheel in Scene Nav moves that camera position along the current view direction and does not edit `camera.fov` or the full-frame-equivalent mm field.

**Navigation follows the pointer.** While an orbit, pan, look, wheel dolly or
WASD move runs, the camera pose lives in `src/services/sceneCameraNavDraft.ts`
instead of the timeline store. Rendering and the scene overlay read it
(`getInterpolatedTransform`, `resolveSceneClipTransform`), and only a
camera-only frame is requested. The final pose is written once through the
normal path: keyframes at the playhead when the pose is keyed or recording,
otherwise the clip transform. Overlapping gestures (right-button look
while WASD moves) share one batch (`usePreviewSceneNavHistory`): one undo step and
one saved revision for the whole navigation.

**The write waits for a quiet pause** (`src/services/sceneCameraNavCommit.ts`).
Releasing the keys or the button writes nothing; the pose stays staged and keeps
showing, and 400 ms later it is written in its own editor transaction (one undo
step, one revision, named after the first gesture). A navigation gesture within
the pause continues the same pose. Any other input writes the pose first, before
its own handlers run: a key other than WASD/QE in or over a preview (Undo, Play,
shortcuts), a click or wheel outside the canvas or on a badge, gizmo or control,
leaving or hiding the window, and a direct camera write from the Properties panel.
Before, the write ran at the release: it re-rendered the editor and both 3D
composition planes before the last steps of the drive reached the screen, so the
picture froze and then jumped on (seen as the camera drifting on after release).
Without a project session (legacy history) the pose is still written at the
release, inside the gesture batch.

**Navigating during playback.** A camera without position or rotation keyframes
(and not recording) stages a timeless pose (`clipLocalTime: null` in
`sceneCameraNavDraft`): it shows at every playhead time, so an orbit during
playback no longer snaps back each frame while the playhead moves on, and it is
written once, after the quiet pause, to the clip transform. A keyed or recording
camera keeps a pose staged at the playhead time it was made at, and it is written
as keyframes there: during playback that is camera recording. A timeless pose
there would show one pose over the whole animation and land as one keyframe at
an arbitrary time. Camera moves request a camera frame
(`RenderLoopFrameReason.cameraFrame`), which during playback is rendered between
the composition's sampling deadlines and is not skipped as a duplicate frame, so
the camera turns at display rate instead of the composition frame rate.
Measured headless (25 fps stage, 2 s orbit drag during playback): 1 store write
instead of 19, no snap-backs, 58 main-preview presents instead of 27-28 (p50
33 ms apart instead of 56-58 ms; playback alone gives 48).

**Orbit and pan follow WASD.** An orbit or pan that runs while WASD/QE fly keeps
the flight: the orbit moves its pivot and start pose by the distance the camera
flew since the orbit's last step (`followSceneOrbitCameraDrift`), and pan moves
from the current pose by the pointer delta since its last step. Before, both
recomputed the pose from where the gesture started and pulled the camera back
every pointer move (W plus orbit: 0.06 units in 1.7 s instead of 2.3). Look was
already incremental.

Release of a 0.7 s WASD drive, same headless setup as below:

| | Before | After |
|---|---|---|
| Release event (key-up) | 47-50 ms, of it ~46 ms React re-render | 0.8 ms (right-button look: 3.7 ms) |
| Final pose on screen | after the stall, ~70 ms behind | in the frame of the release |
| Long tasks right after release | ~70 ms, then 19-23 ms and ~10 ms | none over 10 ms |
| Store write, React re-render, two child composition renders | at the release | 400 ms later, while the picture stands still |

The rendered picture is still one WASD tick behind the staged pose: the render
loop's animation frame runs before the WASD tick of the same frame. The WASD frame loop binds to that
shared batch (`bindSceneNavGestureCallback`), not to the key press: a key pressed
during a right-button look only has a short automatic input gesture, and a loop
bound to it stopped after the first few frames until the key was pressed again.
Writing every pointer sample to the
store re-rendered Preview, Timeline and Properties and made the camera lag
75-170 ms behind the pointer on a full stage scene.

Measured in a headless repro (dev server, AMD RDNA 3 iGPU, Linux software
presentation; a stage with two GLB models, eight planes cropped from one 4K
composition with analog effects, a second preview on another 4K composition;
3 s orbit drag):

| | Before | After |
|---|---|---|
| Pointer moves handled in 3 s | 24 | 80 (input rate of the test driver) |
| Script time per camera move | ~90 ms | ~12 ms, presentation included |
| Long animation frames | 20, mean 74 ms | 2-3, only the store write (50-80 ms; now in the pause after release) |
| Main preview presents | 11/s, p50 86 ms apart | 27/s, 15 ms (p90 24 ms) from input to present |
| Child composition renders per orbit frame | 1 | 0 |
| Second preview presents, idle / orbit | 39/s / 17/s | 1/s / 1/s (now 0 while nothing requests a render) |

WASD/QE work while the pointer is over the preview even when focus is in another
panel; the first key moves focus into the preview and is kept from global
shortcuts (A, E). Text fields and dialogs keep their keys
(`shouldClaimHoveredSceneNavKey`).

Timeline-camera orbit gestures preserve their actual world pivot with the arriving pose keyframes. Choosing **Continuous / Orbit** on the starting rotation keyframe replays that orbit even away from the world origin and with off-axis framing; Shortest Path keeps the direct move. See [Rotation Path](Keyframes.md#rotation-path).

Camera Edit mode uses a temporary edit-view camera with its own 35 mm default lens, independent from the timeline camera's lens. Factory `3D EDIT` previews activate it even before a timeline camera is available; regular previews activate it while the playhead is over a camera clip, preserving normal 2D layer editing elsewhere. Orbiting, panning, and zooming this view does not write transform changes back to the real camera clip; entering and leaving Edit mode blends between the edit-view camera and the timeline camera. The free camera always orbits the scene origin `(0, 0, 0)` and is not retargeted by timeline or viewport selection. In that edit-view, shortcuts `1`, `2`, and `3` animate to orthographic Front, Side, and Top views, and `4` animates back to the normal edit-view camera. Edit views draw a projected Blender-style world grid that animates with the camera view instead of snapping as a screen overlay: Front uses XY at `z=0`, Side uses YZ at `x=0`, and Top/free camera uses XZ at `y=0`. In the camera edit views, wheel zoom and Shift-drag/MMB/RMB pan only move the temporary viewport, regular 3D object handles stay visible and selectable, and selecting a non-camera 3D object activates the same native scene gizmo used by the normal preview. The real timeline camera is drawn as a small projected camera wireframe with a direction/frustum indicator. The full viewport gizmo appears only when that camera clip is selected in the normal edit-view camera, and explicit gizmo drags still edit the camera clip through the normal transform/keyframe path. Camera clips do not show a viewport gizmo in the normal view.

Camera rotation keyframes interpolate through the shortest angular path so timeline flights do not spin the long way around when yaw, pitch, or roll crosses a 360-degree wrap. Camera Position X/Y/Z and rotation keyframes render through world-pose interpolation: the camera eye and target are interpolated between keyed world poses, while camera scale keyframes are ignored by the camera pose.

### Scene Lights

Create a light clip on the timeline: right-click empty space on a video track and choose `Add Layer > 3D > Light`.

- Light clips are always 3D scene controller clips and do not render visible geometry in the final frame.
- Supported light types are `Point`, `Panel`, and `Environment`.
- Point and panel lights affect native primitive meshes, 3D text, and imported OBJ/FBX/glTF/GLB meshes in the shared native mesh shader.
- Environment lights contribute ambient scene light instead of having a position.
- Environment lights can reference an image media item as an environment map. The map lights raster meshes and strands by its diffuse irradiance (spherical harmonics), so light arrives from the map's bright side; choosing a map also sets the light color to the image's average color.
- The Light tab exposes type, color, environment map, intensity, diameter, shadow toggle, and shadow strength.
- Intensity, diameter, color, and shadow strength are keyframeable.
- The Transform tab controls the light position and rotation; panel lights emit along their local negative Z direction.
- In raster, shadows fall only where strands or face cables are involved: strands shadow themselves and lit meshes, meshes shadow strands, but meshes do not shadow each other. The path tracer shadows every light.

### Render Engine

The preview toolbar switches the active composition between **Raster** and **Path
Traced** and sets the path tracer's render scale (½, ⅔, 1). The scene renders in
HDR (`rgba16float`) for both engines and is tone mapped when it enters the
compositor (Standard, AgX, ACES, Neutral; Auto picks Standard for raster, AgX for
path traced). The camera's **Physical Camera** section adds exposure, tone mapping,
f-stop, focus distance and shutter angle. Environment lights with an HDRI light
raster meshes and strands by spherical-harmonics irradiance. Details:
[Path Tracing](./Path-Tracing.md).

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
  default orientation as PLY. Diagnostics: `Logger.enable('SplatLod')` logs each new draw list
  (splats, leaves per level, resident chunks, free pages); clamped pools, overflowing budgets,
  full pools and failed chunk reads are warnings.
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

## Properties Tabs

| Clip type | Visible tabs |
|---|---|
| Regular 2D clip | Transform, Color, Effects, Masks, Analysis, Tracking |
| Camera clip | Transform |
| Light clip | Transform, Light |
| Imported model clip | Transform, 3D, Color, Effects, Masks, Analysis |
| Gaussian splat clip | Transform, Color, Gaussian, Effects, Masks, Analysis |
| Splat effector clip | Transform, Effector, Effects, Masks, Analysis |
| 3D text clip | 3D Text, Transform, Color, Effects, Masks |

The Transform tab is context-sensitive:

- For normal 3D layers, it shows position, scale, rotation, opacity, blend mode, and 3D toggles. Scale All is stored as `scale.all` and multiplies X/Y/Z at render time, so uniform scale and axis scale can be animated independently.
- 3D object position fields use scene units. Regular 2D clips still display composition pixel units.
- For camera clips, it becomes scene-navigation and lens controls.
- For gaussian splats, it behaves like a normal 3D object transform surface plus 3D effector toggle.

## Export

3D layers are included in export.

- Scene camera resolution, scene-layer collection, splat runtime preparation, preload, and readiness share the same scene contract across preview, nested, and export.
- Exported 3D video planes use decoder-provided `VideoFrame` textures when available, matching the 2D export compositor frame timing.
- Gaussian splats can export through prepared or direct native scene modes while keeping identical scene-camera semantics.
- Export waits for shared 3D and splat readiness before capture so preview and export stay aligned.

## Key Files

| File | Purpose |
|---|---|
| `src/engine/native3d/NativeSceneRenderer.ts` | Shared native 3D scene renderer entrypoint |
| `src/engine/native3d/passes/MeshPass.ts` | Native primitive mesh, imported model, and 3D text render pass |
| `src/engine/native3d/assets/ModelRuntimeCache.ts` | Native OBJ / FBX / glTF / GLB runtime cache, centering, and normalization |
| `src/engine/native3d/assets/TextMeshCache.ts` | Native font-outline text mesh cache and extrusion generator |
| `src/engine/scene/types.ts` | Shared scene runtime and effector types |
| `src/engine/scene/SceneCameraUtils.ts` | Shared scene camera resolution |
| `src/engine/scene/SceneEffectorUtils.ts` | Renderer-neutral object-level effector math |
| `src/engine/scene/runtime/SharedSplatRuntimeUtils.ts` | Shared splat runtime request and readiness helpers |
| `src/engine/gaussian/loaders/SplatTransformLoader.ts` | SuperSplat-compatible splat-transform loader adapter |
| `src/engine/gaussian/core/SplatOrderSorter.ts` | Worker-backed realtime splat order buffer |
| `src/engine/render/RenderDispatcher.ts` | Shared scene routing plus splat runtime/readiness integration |
| `src/engine/native3d/passes/EffectorCompute.ts` | Native gaussian-splat effector deformation pass |
| `src/services/layerBuilder/LayerBuilderService.ts` | Scene-layer construction for preview and nested rendering |
| `src/engine/export/ExportLayerBuilder.ts` | Export layer building for shared scene content |
| `src/engine/render/nestedComp/sceneNestedCompositions.ts` | Shared render of 3D composition planes (one per composition frame) |
| `src/engine/render/dispatcher/sharedScene3DProcessor.ts` | Renders 3D composition frames before the scene pass; reuses them for camera-only frames |
| `src/services/sceneCameraNavDraft.ts` | Live camera pose of scene navigation, staged until it is written to the store |
| `src/services/sceneCameraNavCommit.ts` | Writes the staged camera pose in a quiet pause after navigation, or before other input |
| `src/components/preview/usePreviewSceneNavHistory.ts` | One history batch for overlapping navigation gestures |
| `src/engine/native3d/sceneRenderer/planeUniforms.ts` | Plane size and UVs of a source region |
| `src/utils/sourceRect.ts` | Source region validation |
| `src/engine/export/preloadGaussianSplats.ts` | Shared splat preload and export preparation |
| `src/components/panels/properties/TransformTab.tsx` | Context-sensitive 3D transform and scene-navigation controls |
| `src/components/panels/properties/Model3DTab.tsx` | Imported model material, texture, shading, and UV controls |
| `src/components/panels/properties/LightTab.tsx` | Light clip type, color, environment map, intensity, diameter, and shadow controls |
| `src/components/panels/properties/GaussianSplatTab.tsx` | Gaussian splat render settings tab |
| `src/components/panels/properties/SplatEffectorTab.tsx` | Splat effector settings tab |

## Supported Formats

| Format | Current support | Notes |
|---|---|---|
| `.obj` | Supported | Imported as a 3D model clip in the shared scene contract. |
| `.fbx` | Supported | ASCII and binary mesh geometry is imported as a 3D model clip in the shared scene contract. |
| `.gltf` | Supported | Imported as a 3D model clip in the shared scene contract. |
| `.glb` | Supported | Imported as a 3D model clip in the shared scene contract. |
| `.ply` / `.compressed.ply` | Supported | Gaussian splat import with Morton ordering where needed. |
| `.splat` | Supported | Gaussian splat import. |
| `.ksplat` | Supported | Loaded through `@playcanvas/splat-transform`. |
| `.spz` | Supported | Loaded through `@playcanvas/splat-transform`. |
| `.sog` / `.zip` | Supported | Loaded through the bundled SOG/zip reader path. |
| `.lcc` | Supported | The first returned LOD table is used. |
| `.lod.zip` | Supported | MasterSelects streamed LOD package from `scripts/build-splat-lod.mjs`; finer levels stream per view. |

## Limitations

- Composition-level camera settings are available alongside camera clips.
- Raster environment maps give diffuse light only, without reflections; OpenEXR maps are not supported.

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


### Additive camera shake

Camera clips have a separate **Camera Shake** inspector section: keyframe **Strength** (degrees), **Frequency** (Hz), and **Seed**. Zero strength bypasses the movement exactly. The deterministic smooth-noise motion adds small local translations plus pitch/yaw/roll after the complete authored pose/orbit and live-navigation solve. Existing camera pose/FOV keys and orbit pivots remain intact; shake works independently of Physical Camera processing, in raster preview and export. Saving and loading preserves the separate settings and curves. Animate strength to build tension, create an impact, then return to zero for matching loop endpoints.
