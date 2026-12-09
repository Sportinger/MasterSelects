[Back to Nodes](./Node-Workspace.md)

# The bundled node groups

For developers and agents. User docs: [Adding nodes](./Node-Adding.md).

A node group is a ready-made part of an effect, built from normal nodes. This page lists the groups that come with the editor and the rules they follow. The full inventory is in the [Node Catalog](./Node-Catalog.md).

## How a group behaves

- Each inserted node has typed boundary inputs and outputs and an expandable interior.
- Shared literal constants stay inside; effect-owned values become input sockets, so an instance never silently binds to another effect's parameters.
- Connect the required inputs to finish the graph; incomplete graphs use the existing paused-effect behavior.
- Sampling blocks retain their lexical coordinate/sequence semantics.
- Changing an instance's interior makes it a local editable group.
- The definitions can be added to other image-effect graphs.
- Exact structural recognition also replaces matching, ungrouped primitive patterns when an existing image graph is opened. It preserves parameter bindings and stable internal IDs; changed formulas and unexpected intermediate fan-out stay local.
- Explicit ungrouping is retained.
- Editing a shared instance's processing steps or name detaches that instance into a local group, leaving other instances unchanged.
- Saved graphs retain the definition ID, revision and internal identity/layout map.
- The library uses bundled definitions; a project-authored definition library and execution in audio, Flock or scene graphs are not implemented yet.

## The add menu

- The canvas context menu has three levels, each with nested category submenus.
- On a touch screen (no hover) the menu does not close when the pointer leaves it; it closes on a tap outside or a choice.
- **Nodes**: basic building blocks by category (Inputs, Values & Time, Math, Logic &
  Switch, Vector & Convert, Color & Mask, Coordinates & Lens, Sampling & Filter, Time &
  Motion, Patterns & Fields, Text & Glyph, Analog Signal, Geometry, Splat Transform, Splat
  Attributes, Crop & Fade, Shading, Particles, Forces & Physics, Tracking & Depth, Output & Render). Clip stages and controls are filed into the same
  categories: AI under Inputs, Keyframes and the controls (labelled "(Control)") under
  Values & Time, Math, Time & Motion or Geometry, Transform under Coordinates & Lens, Mask and Color Grade
  under Color & Mask.
- **Node Groups**: reusable compositions of nodes, by the same categories.
- **Effects**: complete looks by group (Color & Tone, Blur & Sharpen, Lens & Distort,
  Print & Halftone, Text & Glyph, Analog & Glitch, …).
- Nodes and Node Groups list every building block of every graph kind (image, analog signal, 3D relief, face cables, splat, particles); each submenu shows how many entries it holds.
- A choice goes into the effect under the pointer or the selected effect node when that graph accepts it, otherwise into an existing effect of the matching kind, and otherwise into a new one: image nodes create the clip's free **Node Graph** effect on first use, splat nodes a Splat Exploration effect, and so on.
- The tooltip names the destination.
- Search at the top matches names, categories, descriptions and synonyms (for example "green screen" finds Chroma Key) and shows where each result lives.
- The menu supports hover, click/touch and keyboard activation (Enter or Right opens a submenu, Escape or Left closes it).
- Hover is forgiving: an open submenu stays open while the pointer crosses sibling rows on its way into it or briefly overshoots, submenus never show a scrollbar, and the whole menu closes on its own about a second after the pointer leaves it (or 1.5 s after opening if it is never entered; a typed search keeps it open).
- Insertion is one undo step and opens a collapsed destination effect; a locked or exporting clip reports the reason in the menu.

### Insert on a cable

- Right-clicking a cable inside an effect graph also offers that graph's Nodes and Node Groups, without type filtering.
- The menu opens with the focus in its search field, so typing a node name searches instead of reaching the timeline's shortcuts, and Enter inserts the first match.
- The chosen node is placed at the pointer and wired between the cable's ends in the effect's own graph (preferring ports of the cable's type), in one undo step; if a side cannot connect, the node stays unconnected there, the original cable remains, and the console says how many sides joined.

### Free-standing groups

- **Empty Effect** (last entry of the canvas menu) creates a free-standing, still empty effect space at the pointer: only its clip input and output cards, not rendered until it is wired into the chain or enabled.
- While it holds nothing else, drag the grip in its lower-right corner (or focus the grip and use the arrow keys, Shift for larger steps) to size the frame; the output card follows the right edge and each resize is one undo step. Once a node is added, the frame follows its content again.
- Free-standing work: an image node added from the menu without a target becomes its own free-standing group at the pointer (a detached effect that is not rendered and not part of the clip chain; the chain flows around it).
- Cutting a chain cable frees the effect group it feeds, or the last group before the clip output; the chain closes around it.
- Wiring a free group into the chain, or enabling it in the Effects tab, attaches it again.
- Inside an image graph, loose nodes that do not feed the output may stay unconnected: only the path to the output has to be complete, so a loose node does not pause the effect.

## Groups by category

### Color & Mask

- The Fisheye node groups include Lens Projection, Chromatic Aberration, Lens Vignette and Lens Coverage; its other processing areas are advanced building parts.
- The **Color & Mask** category includes **Hue Shift** (the HSV block of Hue Shift graphs saved before 2026-10) and the colour recipe blocks of the rebuilt colour effects (Brightness Curve, Contrast Curve, Exposure (Stops), White Balance, Saturation (Gamut-Safe), Hue Rotate (OkLCh)), all built from existing conversion, vector and scalar math nodes rather than separate opaque operators.
- They are also in the inspector's **Add node** selector of other supported image-effect graphs.
- The parameter and constant folders only organize the original effect; they are not processing blocks.

### Sampling & Filter

- The **Sampling & Filter** category provides **Texel Offset**, **Gaussian Weight**, **Normalize by Weight**, **Pair Tap Offsets** and **Merge Pair Weights**. These expand into existing vector, scalar and conversion operators.
- Exact matching formulas become shared instances; edited formulas and user group boundaries are preserved.
- Box and Gaussian Blur are separable graphs organized into Premultiplied Source (cached), Radius & Tap Count, Horizontal Pass, Vertical Pass and Straight Alpha Output; each pass uses one Pair Tap Offsets, two kernel weights and one Merge Pair Weights block, so another kernel (a tent, a custom curve) only replaces the two weight nodes.
- Motion, Radial and Zoom Blur are organized into Premultiplied Source (cached), Blur Range, Tap Counts & Box Length, Stage A (short box, cached), Stage B (coarse taps) and Straight Alpha Output.
- Details: [Effect system → Editable blur kernels](./Effect-System.md#editable-blur-kernels).
- **Natural Logarithm** and **Ceiling** are available as scalar math nodes.

### More blocks

- **Node Groups** also offers bounded sample count, scale from center, luminance saturation, contrast, bright-pass and Sobel blocks.
- **Text & Glyph** contains cell-grid, tone-to-index and atlas-alpha blocks; **Time & Motion** contains the stateless decay/max blend used by ASCII Ghost.
- Font-atlas and history sources stay outside these blocks, so the resource owner and processing inputs remain visible.
- All blocks expand into existing operators; their insertion does not add a render pass.

### CRT Screen

- CRT Screen organizes its untouched default graph into curvature, sampling, scanline, phosphor-mask, flicker and final color/alpha stages.
- **Node Groups → Coordinates & Lens** includes Radial Curvature, **Sampling & Filter** includes Clamped Image Sample, and the advanced building parts include Phosphor Stripes and Sine Wave. Both CRT sine branches share one recipe; compatible Glitch clamp/sample pairs share another.
- Their ports name the actual inputs (including radians, pixel width and UV bounds), while timeline time and source images stay outside the blocks.
- Existing user groups and earlier detached compositions are preserved.

### Kaleidoscope: coordinates

- Kaleidoscope's graph uses three registered, versioned definitions: **Cartesian to Polar**, **Mirror Repeat**, and **Polar to Cartesian**. Each behaves like one typed node when collapsed and opens into editable primitive nodes.
- One public input can feed several internal ports; connecting or disconnecting that input updates all consumers together.

### Fisheye

- Fisheye uses the same system. Its six main areas contain 20 subgroups, including three **Restore Lens Coordinates** instances (red, green and blue), each containing two reusable **Divide X** nodes. Both definitions are available to other image graphs.
- The remaining subgroups organize constants, sample offsets, lens space, projection, radius/zoom, frame borders, channel assembly, vignette and sample resolve.
- The sample reducer sits at the end of the graph; frame input and image output sit outside the internal folders.
- Opening just the effect exposes eight cards; opening every level exposes the original 250 primitive nodes.
- Collapsed local folders expose one input per incoming signal, even when several internal nodes consume it.
- Reconnecting or disconnecting that socket updates all of its original leaf endpoints; expanding still reveals the individual wires.
- Value outputs carry their parameter or constant names in the folder interface.
- Other folder ports are named after what they carry, not after the node type that computes it: an effect's presentation plan names its key outputs (Sigma, Tap Count, Box Length, Is Spin), a clamp that limits a bound parameter to its render range carries that parameter's name (Amount, Exposure, Gamma), and outputs with their own label (UV, Resolution) keep it; only unnamed outputs of several-output nodes read `Node: Port`.
- A plan can also name inputs whose operator names say nothing: Hue Shift's Combine Vector reads Lightness, Chroma and Hue instead of X, Y and Z. Saved original color graphs (before 2026-10) keep their original folders (Color Processing, Clamp & Alpha); the recipe stages apply only to the recipe.
- A node whose result is used through some of its outputs offers only those: the unused Y and Z of a Split Vector whose X feeds another node are not folder outputs.
- A node with no used output still offers all of them, so a new result can be wired out.
- The Fisheye upgrade preserves all primitive IDs, parameter bindings, sampling scopes and arithmetic, generating the identical shader without additional passes.
- Only the original six-folder organization is reorganized automatically; custom folders are retained.
- New exact recognition rules can extract patterns within a folder but never across its boundary.
- Migration revisions avoid regrouping a previously ungrouped instance.
- Nested instances retain their children's identities and positions through save/reopen and detach locally when edited.

### Hue Shift

- Hue Shift uses the same expandable composition model: new instances rotate hue in OkLCh (RGB to OkLCh, wrapped hue addition, OkLCh to RGB); graphs saved before 2026-10 keep their RGB-to-HSV block.
- Its Shift value remains outside the shared interior as a normal effect-owned parameter, so keyframes and the original 0–1 turns contract stay intact (the inspector shows degrees).
- Existing flat Hue Shift graphs are recognized by structure and retain their primitive IDs when the composition is opened.

## Effects with named stages

- Named stages also exist in Sharpen, Glow/Edge Detect, Wave/Twirl/Bulge, Pixelate/Mirror/RGB Split/Blockify/Block Mosaic, Brightness/Contrast/Saturation/Exposure/Levels/Temperature/Vibrance/Threshold/ Posterize/Invert, and all 19 ASCII/Glyph variants (including ASCII Ghost).
- Untouched default graphs receive named parameter, resource and processing stages once.
- Custom wiring, existing user folders and explicitly removed folders are not replaced.
- Interleaved branches stay separate where a folder would make the visible signal path cyclic.

## What the colour effects look like inside

- Brightness, Contrast and Saturation open as real math graphs rather than opaque effect cards. Their Amount value remains the existing effect parameter, including its keyframes and original Min/Max/Default contract; the inline value and inspector edit that same binding.
- RGB arithmetic is clamped before it is recombined with the unchanged source alpha, and graph layout, constants and connections persist with the effect through history and project save/load.
- The same applies to Exposure, Levels, Hue Shift, Temperature and Vibrance. Their inspectors retain the original parameter schemas and keyframes while the canvas shows the actual scalar/RGB arithmetic, colour-space conversions (sRGB/linear, OkLCh, HSV), channel reducers and range/gamma stages.
- Rewiring those nodes changes the compiled result; source alpha continues directly to the final combine node.
- Threshold exposes Rec.709 luminance, strict comparison and scalar selection as separate nodes.
- Posterize exposes its effective level floor, multiplication, subtraction, division and final clamp as nodes. Their original Level/Levels controls and keyframes remain the graph bindings, while alpha follows the same direct split-to-combine path.
- Vignette exposes its real coordinate-driven graph as well.
- A normalized fragment coordinate node feeds the center, aspect, distance and smoothstep chain; it is not the texture-transform UV node.
- Amount, Size, Softness and Roundness remain the original effect-owned controls, and the graph stays on the contextual fullscreen render path rather than the pixel-only inline stack.

### Analog Signal Lab

- Analog Signal Lab appears as its actual signal chain rather than one opaque effect card.
- PAL, RF, VHS, receiver, decoder and display nodes expose the original effect parameters through the shared inspector, including the PAL decoder and tape-speed selects.
- Connections are project data: edits, layout and incomplete wiring use the same graph owner, history and save/load path as the effect, with no parallel UI copy.

### Voxel Relief

- Voxel Relief opens as an editable group with nested geometry and height-field steps: frame, UV/image texture, luminance, clamp, power, multiply, add, grid, primitive, instancing, material, mesh, camera, lighting and render.
- The primitive uses one Shape dropdown for Box, Sphere or Cylinder; Box remains the saved default.
- Shared texture, material and mesh operators reuse the scene registry.
- Existing relief parameters and animation bindings retain their values when opening an older project.

### Gaussian splats

- Gaussian Splat Exploration uses the shared composition mechanism: **Node Groups** contains Particle System under Particles, and Splat Cleanup, Splat Rays and Mesh Overlay under Output & Render.
- Expand the Particles group to edit its simulation and connected forces.
- Splat branch groups with one rendering output can be bypassed from their compact node or expanded group header.
- The action mutes that output and skips its upstream GPU work while retaining its controls and connections.

## Math, Value, Split and Combine

- Math cards put A and B on the left, the operation between them, and the result on the right.
- The operation dropdown is available in the selected node's inspector, keeping the canvas card focused on ports and values.
- Changing modes keeps the node identity, compatible links and numeric bindings; inputs absent in the new mode disconnect in the same undo step.
- Flock math cards offer all operations supported by the Flock registry.
- Numeric **Value** cards use a white accent and show the editable number to the left of the output connector.
- A Value card driven by an effect parameter is titled with that parameter (**Radius**, **Length**) instead of "Value"; its outputs in a folded folder read "Radius: Value". Their **Type** dropdown is available only in the right inspector.
- Image graphs offer Float and Integer; Integer truncates toward zero after parameter animation while retaining the shared numeric signal port.
- Changing type preserves compatible connections and parameter bindings.
- Vector **Split** and **Combine** are each one adaptive inspector workflow backed by explicit typed operators (`vec2`, `vec3`, or `vec4`).
- The Components dropdown changes the persisted typed variant; in an image graph, component ports are labeled R/G/B/A while retaining stable x/y/z/w port identities.
- Dragging a vector cable to a Split input, or a Combine output to a vector input, can select the one matching variant atomically with the connection.
- Compatible port IDs and exact signal types retain their cables.
- Incompatible existing cables remain visibly invalid and pause that graph until repaired; they are never silently reinterpreted or disconnected.
- Image-to-vector and vector-to-image boundaries remain explicit conversion nodes.

### Number ranges

- Unconnected operands can be dragged or typed directly; the touched number updates immediately while dependent calculations finish independently.
- For graph-local constants, inline and inspector controls share the same saved Min/Max/Default preference.
- Registry values are the fallback; typed values clamp to the effective range and right-click resets to the effective default.
- A numeric Value literal may use any finite customized range, while parameters with domain constraints retain their registry limits.
- The preference is editor-local; the actual constant, graph layout and groups persist with the project graph and participate in undo, save and load.
- Relief math values use a shared 16-byte GPU sample of the center grid cell; the tooltip identifies that sample because field values vary across the image.
- The inspector shows those same live connected inputs and results.
- No additional video decoder is opened.
- Values, operation changes and their bindings support undo and project saves; unavailable live values are shown as a dash.
