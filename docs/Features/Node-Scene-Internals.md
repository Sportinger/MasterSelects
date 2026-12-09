[Back to Nodes](./Node-Workspace.md)

# How tracking and 3D nodes work inside

For developers and agents. User docs: [Face Cables and stabilization](./Node-Tracking.md) and [Nodes for 3D scenes](./Node-3D-Scenes.md).

Tracking, depth and stabilization are saved results that the graph points to. The 3D scene graph runs live in preview and export.

## Tracking and bakes

- Face Cables is a cyan group containing four nested groups: Tracking, Surface & depth, Cable physics and Cable rendering.
- MediaPipe produces landmarks; separate nodes smooth them, build anchors and construct the face mesh.
- Image depth passes through calibration and depth-to-mesh before the two meshes meet at **Stitch Surfaces**. Both collision nodes use the same mesh-collision operator.
- The shared Wind operation remains used by both cable physics and Flock's CPU/GPU solvers.
- The inspector can add reusable force/value and surface operators.
- New surface operators copy compatible incoming connections from the existing stage; their parameters remain independent.
- Single inputs can also be connected using inspector dropdowns.
- Required inputs, incompatible types, cycles and unsupported executor combinations are rejected.
- Physics, smoothing and surface changes require a new bake; appearance/UV/material changes in the scene graph render immediately.
- Existing artifacts remain usable until a successful bake replaces them.
- Video/image Source also exposes **Face landmarks** and each Face Cables effect's **Saved scene depth**, alongside the existing audio-analysis outputs.
- Tooltips mark saved, missing or stale data.
- Precise tracking is restored from its existing local sidecar when the workspace opens.
- Connect landmarks to smoothing, anchors or a compatible face-mesh input; connect calibrated saved depth directly to Depth to mesh.
- The references persist in the executable effect graph without copying the tracking series or depth payload.
- Wires still originate at Source when nested or effect groups are collapsed, and can be disconnected/reconnected there.
- The inspector's Connections dropdown also offers compatible Video Source artifacts; missing or stale entries are disabled.
- A connected saved-depth reference makes Bake cables reuse that depth without model inference. Its original calibration is retained; source, timing, tracked pose and mapping checks reject stale data before replacing the previous bake.
- At present saved scene depth can feed consumers inside its owning cable effect; its calibrated coordinates are not a general interchangeable depth asset across effects.
- A missing tracking cache requires precise tracking again.
- Raw depth-video media files and general pose/hand-tracking series are not yet Source artifact outputs.

### Stabilization

- Clips with baked face/lip stabilization show a separate **Stabilization** group: **Video Source / Face landmarks → Face or Lip stabilization → Transform keyframes → Clip Transform**.
- The last connection targets the actual 2D or 3D transform; opening the graph does not rebake, duplicate keys or change the clip.
- Expand/collapse and **Focus** work like other groups.
- **Byp** on the group or its nodes switches the existing stabilization bypass, preserving the keys and manual clip transform.
- Group and node positions, provenance and bypass support project storage and history.
- The curve node's animation area opens the same Position X, Position Y and Rotation Z keys that appear on the timeline.
- Bypass disables the generated stabilization keys at playback and removes their recorded image mapping from saved Face Cables geometry.
- Tracked facial movement and simulated cable shapes remain. This correction uses the bake's saved mapping provenance, including existing depth bakes; older artifacts without that provenance need a new cable bake.
- The saved geometry itself is never modified.
- The bypassed stabilization keys turn gray in timeline rows, clip markers and curve editors; their curve segments become dashed while remaining editable.
- The stabilization inspector shows the target clip, tracking availability and bake status.
- New bakes record Face/Lips, center lock, smoothing, tracking revision and sample counts. It identifies changed inputs, retracking, edited curves and removed keys.
- Older projects show their existing chain with **Baked · settings not recorded** and unknown settings; they do not guess whether Face or Lips was used.
- The **Next bake** controls run the existing stabilization calculation on an unlocked, supported 2D clip with tracking available.
- Baking replaces its Position X/Y and Rotation Z channels; Undo restores the previous keys and provenance.
- Dashed cables show recorded bake dependencies, remain visible without selection, and have no live flow animation or cable-editing actions.
- Playback reads the saved curves; changing the landmarks or bake settings requires another bake.

### Source clip for time effects

- A **texture** is the current frame only.
- Time effects (Slit Scan, Time Stack) need other moments of a video, so they have a second input, **Source clip** (`clip` signal, amber).
- On a clip with source video, a read-only `clip` cable runs from the Source card straight to the time effect, past any preceding effects: the time effect reads the original source video, not the processed texture on its main input.
- Generated sources (motion shapes, text, nested compositions) have no source clip.
- The time effect's clip input then stays empty and its card shows **No source clip**; the renderer skips the effect and passes its input through.
- When an effect group is expanded, the cable ends at the history sampler inside it.

## 3D scene graph

- A gold **3D Scene** group exposes an executable surface graph for video/image planes and baked Face Cables:

```text
Decoded frame + UV transform -> Image texture -> Surface material
Plane geometry / Source geometry + Material -> Mesh -> 3D transform -> 3D render
```

- `Primitive geometry` is another input to the same Mesh node. Its Box, Sphere and Cylinder choices persist on the node and render through the existing native mesh path; Box is the default.
- The connected material currently supplies solid tint and opacity to these primitives.
- Image textures and UV transforms remain plane/ source-surface features rather than being silently projected onto a primitive.
- Rewiring changes rendering: a material without a texture uses its solid color; a mesh without geometry/material or a disconnected render output produces no object.
- UV scale/offset, tint, opacity and plane size are independent parameters.
- Source geometry reuses the saved face/depth/cable bake.
- Removing the transform from the connected path bypasses the clip matrix without deleting its keyframes.
- The same saved definition reaches preview, nested compositions and export.
- No GPU objects or media handles are serialized.
- A saved explicit graph takes precedence over the generated default when effects change.
- Camera/light references still follow their clips' timing and visibility and expose their original settings.
- Models, splats, voxel relief and Flock retain their specialized geometry renderers and field-backed scene projections.
- The image surface executor currently renders one connected mesh per clip, not an arbitrary multi-object scene or shader program.
- Executable 3D scene nodes also support **Byp**.
- **Clip Transform** passes the object through without its transform or transform keyframes, which turn gray.
- **UV** passes through the incoming UVs.
- Muting **Frame** or **Image texture** leaves the material's solid color; muting **Geometry**, **Material**, **Mesh** or **3D render** hides the connected object. These controls affect preview and export and preserve connections, parameters and keyframes for re-enabling or undo.

### Effects and execution boundary

- With one visible 3D object plus any number of lights, image effects after the 3D render remain active.
- Lights do not suppress the object's effect stack.
- For Face Cables, effects before the geometry effect process its source texture; effects after it process the rendered scene.
- Preview and nested/export rendering share this routing.
- Multiple visible 3D objects share a depth-tested render target; use a nested composition for scene-wide post effects so one object's effect does not change unrelated objects.
- Multi-effect image stacks execute in order, including repeated brightness/contrast operations.
- The canvas combines domain runtimes; it is not an unrestricted cross-domain shader compiler.
- Reusable force/value connections execute in the cable graph, Flock keeps its typed compiler, Color keeps its grade compiler, and image surfaces use the scene executor.
- Camera/light dependencies remain field-backed.
- New agent tools should use these validated mutations rather than UI coordinates or a separate copy of the graph.
- The image compiler expands compositions inline without additional render passes. Expansion supports up to four nested levels within the existing image graph budgets.

### Shared scene outputs

- Gaussian splat clips expose their scene nodes here.
- The **Splat Exploration** effect adds editable branches for Gaussian attributes, particles and reconstructed mesh wireframes; simulation forces and mesh materials are separate connected nodes.
- See [Splat Exploration nodes](./Gaussian-Splat-Internals.md#splat-exploration-nodes) for execution and budgets.
- Select a Gaussian Surface, Mesh node, or a group containing those outputs and choose **Show output in timeline** in the toolbar or node context menu. This adds a video track with a linked output clip.
- The graph moves into a composition-owned document; each clip edits the same nodes.
- The original output excludes published branches, so mesh and particles are not drawn twice.
- Upstream crops and uploaded scan data continue to share the renderer caches and the same scene camera/depth buffer.
- The output navigation bar links the original, mesh, and particle views.
- Selecting an output focuses its group when available.
- Timeline labels mark `[graph]` and `[out]` clips.
- Output opacity, visibility, and additional transforms are local; the scan alignment and graph clock are shared.
- Moving the original clip moves its outputs once; trimming an output changes its visibility window without restarting the graph.
- Hiding the original does not hide dependent outputs.
- Deleting an output returns its branch to the original; deleting the original retains the graph for its remaining outputs.
- Graph documents and references participate in undo and project persistence.
- Only Gaussian scene branches are published.
- Independent graph retiming, cross-composition output links, and independent graph copies are not exposed.
