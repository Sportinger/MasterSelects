[Back to Nodes](./Node-Workspace.md)

# How the Node Workspace works inside

For developers and agents. User docs: [Nodes](./Node-Workspace.md).

The graph is a view of the clip, not a second copy of it. Every edit goes back to the clip, effect, grade or scene that owns the value, so Properties, timeline, history, preview and export stay one system.

More: [canvas](./Node-Canvas-Rendering.md) · [previews](./Node-Preview-Internals.md) · [controls and keyframes](./Node-Sources-Internals.md) · [timeline graph](./Node-Timeline-Internals.md) · [tracking and 3D](./Node-Scene-Internals.md) · [AI nodes](./Node-AI-Internals.md) · [bundled node groups](./Node-Groups.md)

## Architecture

- The graph is derived from existing clip state and shares the normal render model.
- Nodes carry explicit domain and backing bindings, so edits route back to the authoritative clip, effect, custom-node, or color-grade state.
- Node layout state is saved on the owning clip/domain, while node parameters read from the normal clip fields.

A plain video clip:

```text
Video Source -> Clip Output
```

With processing, in render order:

```text
Source -> Transform -> Masks -> Color Graph -> Effects -> Clip Output
```

- For visual graph owners with audio, audio effects are shown in a separate audio lane and feed the combined `Clip Output` node's audio input.
- Audio-only graph owners use the main lane.
- The graph uses one combined `Clip Output` node for linked or audio-capable clips.
- `NodeGraphDocument` retains the domain graphs behind this common canvas.
- Explicit bindings route each edit to its existing owner; the UI does not maintain a second copy of effect parameters, Flock definitions, color grades or 3D settings.
- The graph projection is deterministic.
- Runtime preview uses the existing layer builder; the export layer builder excludes the AI custom-node runtime.
- The AI tool registry also exposes `getNodeWorkspaceDebugState` and `sendAINodePrompt` for graph inspection and AI-node authoring.
- Graph editing writes through to the owning clip fields so Properties, timeline state, history, preview, and export remain one system.

### Which graph a panel shows

- The Node Workspace is a dockable, unified view of the canonical node-graph document of the composition or a timeline clip.
- With the source set to **Active** it follows the same primary selection rule as Properties: the last clicked selected clip is used, with a fallback to the first selected clip.
- Linked video/audio clips resolve to one graph owner: selecting either side opens the visual clip's graph, while the linked audio clip feeds the source node's audio and analysis ports.
- Each Nodes panel has its own **Node graph source** selector.
- **Timeline** is the default and shows the whole composition; **Active** follows timeline selection.
- The lock button beside it switches between keeping the shown graph and following the selection.
- Selecting a clip pins that panel to its graph even when another clip is selected or selection is cleared.
- Additional Nodes panels can show different clips; assignments persist with the dock layout.
- A missing assigned clip shows an explicit unavailable state instead of silently following another clip.
- Choose Active to release the assignment.
- Clips in other compositions become available again when their composition is active.
- Whether the inspector is shown belongs to the Nodes panel, not to the selection.
- Clicking nodes, clips, strip segments or transitions, picking a clip in the timeline, opening a clip's lane, double-clicking a node and following a link from Properties to a driving node all leave a hidden inspector hidden. Its content still follows the selection, so showing it again presents the current pick.
- The composition view and every clip graph of a panel share this state. It survives switching panels and reloading, with one value per Nodes panel.
- Only explicit commands open the inspector: the handle; **Catalog** and **Effect presets**, which show their content in it; a node's **Animation** badge or **Edit transform curves**, which open the animation editor there.
- On a phone the inspector is an overlay drawer and starts closed, independently of the desktop value.

### Connections

- Links can be edited directly on the board.
- Drag from any socket to a compatible opposite socket to create a new cable, even when that socket already has a connection.
- Only the separate cable grip edits an existing cable.
- Selecting a link and pressing Disconnect/Delete, or right-clicking the link, removes the connection.
- Audio-effect deletion and bypass target the actual audio clip in a linked video/audio pair and participate in undo/redo.
- The visual effect chain always follows the canonical effect stack, including after adding/removing effects in Properties.
- Connecting effect A's output to effect B's input inserts A directly before B and reconnects the remaining chain.
- The node inspector also provides **Move effect earlier/later** controls.
- Properties reorder and node reorder update the same array and renderer.
- Saved custom-node sidechains remain independent.
- Required processing-chain links cannot be left dangling; use bypass to skip an effect.
- Cutting a cable into an effect takes that effect out of the chain as a free-standing group; links between the built-in stages (Source/Slice, Transform, Masks, Color, Output/Target) cannot be unplugged and say so instead of snapping back.
- Cables derived from the clip (source text, time-effect source clips, recorded stabilization bakes) are read-only and explain that when grabbed.
- The canvas, connection dropdowns and saved operator graph validator use the same format restrictions: relative depth must pass through calibration before depth-to-mesh; Stitch Surfaces accepts a face mesh at Primary and a depth mesh at Background.
- The catalog includes these contracts and supports searching their format names.
- Formats here describe intermediate data, not encoded media-file extensions.
- Ports show **IN / OUT**, their name and their semantic signal type.
- Port and wire colors distinguish image/texture, depth, geometry, landmarks, material, UV, collider, force and curve signals.
- Hover or keyboard-focus a port for a compact tooltip with its type, accepted/produced representations and connection cardinality. It sits beside the owning node when space permits; full explanations and coordinate constraints stay in the catalog.
- Enter/Space opens the details, Escape dismisses them; tapping a port also opens details.
- Keyboard focus stays visible without leaving a focus ring after a pointer click.
- Folded groups retain their original ports' contracts.

### Bypass

- Effect and AI nodes include a compact bypass toggle in the node header.
- Effect bypass writes through to the existing effect enabled flag; AI node bypass is stored on the custom node and prevents that generated runtime from processing the preview signal.
- The **Masks** stage offers Byp once the clip has masks (it switches every mask off/on through the masks' own enabled flags), and the **Color Graph** stage once the clip has a grade (the color correction enabled flag).
- Switched-off stages stay in the graph as bypassed so they can be switched back on.
- Transform has no bypass.
- A free-standing effect group does not render; its Byp explains that it must be connected into the chain rather than silently re-attaching it.
- Effect groups also expose **Byp** in their group header, both expanded and collapsed. This switches the same effect enabled flag as Properties and shows **Bypassed** when inactive.
- Individual operator bypass states, graph wiring and effect parameters remain intact; group bypass participates in undo/redo and respects locked tracks and export protection.

### Adding and write-through

- Right-clicking the canvas opens an Add Node menu. It can add AI Nodes at the clicked graph position, force field-backed built-ins such as Transform, Mask, and Color into the graph, and add existing effect types from the **Effects** submenu.
- Right-clicking a removable node also exposes Delete Node; pressing Delete or Backspace removes the selected visual effect, audio effect or AI node, and removes a forced built-in node when it was only shown by the graph.
- The Transform node writes through to the clip model. Its inspector edits opacity, position, scale, rotation, speed, blend mode, and reverse state through the same timeline store actions used by the Properties panel, so preview, export, history, and project persistence continue to see one clip model.
- Effect nodes also expose write-through inspector controls.
- Numeric effect params use the keyframe-aware property path, while boolean/select params use the normal effect update action.
- The graph edits the same effect stack consumed by the existing renderer.
- The inspector can add existing effect types as new Effect nodes. This appends to the clip's normal effect stack, after which the graph projection creates the corresponding node.
- Built-in, effect, AI and color additions share an owned add transaction, including additions from the inspector. Placement joins that transaction.
- Nested actions finish a batch only when they opened it, preserving the outer gesture in both legacy and repository history.
- Projection, automatic placement and viewport framing do not persist layout after an add.
- Empty Timeline canvas offers composition actions only. Inside an expanded clip, the menu names its owning clip and adds at the clicked clip-local position; empty clip-root canvas always targets that root clip.
- **Catalog** opens a searchable live inventory of registered operators, Flock nodes and effects, including signal types, parameters and supported contexts.
- See the [Node Catalog](./Node-Catalog.md) for implementation ownership and extension rules.

### Groups

- Select nodes and press **Ctrl+G** to create a colored subgroup.
- Collapsed groups expose typed boundary ports that still address the original nodes. Their inspector renames them, changes their parent and ungroups them without changing processing.
- Groups can contain groups; layout, hierarchy and collapse state persist with the project.
- Grouping across different runtime owners is rejected.

## Color and Flock

- The focused **Color Nodes** view uses this same canvas, including navigation, cable reconnection, selection and previews.
- Color edits in either view use one mutation owner.
- Corrector and Wheels inspectors expose the same complete set of primary and wheel-channel parameters, with playhead-interpolated values, resets and keyframe actions.
- These compact numeric controls are also reused by the Color entry in Properties' Effects tab; the dedicated Color tab keeps its wheel UI. Flock, Color, Face Cables, Scene and manual clip links share port compatibility, format, input replacement and cycle checks.
- Flock's repeated inputs still accept multiple sources.
- Domain compilers and saved version-1 definitions remain intact; existing projects need no format migration.
- Flock node parameters use the shared compact inspector, with collapsible sections, numeric fields, sliders at suitable widths, reset and supported keyframe actions.
- The link icon exposes a control to Properties.
- The Connections section offers a keyboard-accessible alternative to cable dragging.
- Flock's executable definition appears inside the green Flock group.
- Typed ports, add/delete/duplicate/group/ungroup, bypass, exposed parameters, keyframes and the preset library still use the existing Flock actions.
- Right-click a Flock node (or the canvas with a Flock node selected) for its operator menu.
- Color nodes edit the active grade directly; select a Color node to add Primary/Wheels nodes.

## Effect presets

- Open **Effect presets** in the Nodes toolbar, select an effect card or a node inside its effect graph, enter a name and choose **Save effect copy**.
- The local library stores the effect parameters, enabled state, internal graph, connections, groups and internal node positions.
- **Add copy** appends an independent effect to the selected visual clip in one undo step.
- Editing a copy or deleting its preset does not change other copies or the source effect.
- Presets are available across projects in the same browser profile. They are not cloud-synced or included in project files; inserted effects are saved normally with the project.
- Clip keyframes and external media are not bundled.
- Locked clips and exports prevent insertion.
- Storage failures are shown without replacing the library.
