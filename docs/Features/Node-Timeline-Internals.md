[Back to Nodes](./Node-Workspace.md)

# How the timeline graph works inside

For developers and agents. User docs: [The timeline as a graph](./Node-Timeline-View.md).

The composition graph shows timeline data. Moving a card never changes the timing of a clip.

## Composition graph

- The source selector chooses the root of one shared node graph.
- **Timeline** shows the active composition; **Active** follows the timeline selection and falls back to the composition when nothing is selected.
- A pinned clip starts at that clip's subgraph. Both roots use the same canvas, toolbar, catalog, context and connection menus, presets and inspector.

### Strips and lanes

- Composition tracks are timeline strips with **clip lanes** below them: every timeline clip is one lane, read left to right as `source ▸ Slice ▸ effects ▸ Target`.
- A closed lane is one compact row in start order (index, clip name and `source ▸ in–out · speed ▸ effects/masks ▸ track @ start`, plus `+ audio ▸ track` for linked audio).
- Reusing a source creates another lane with its own slice and effects.
- Transitions are rows between their two clips.
- Rows carry no cables; a strip's chevron folds all its lanes.
- Clicking a row selects its timeline clip without opening it or moving the camera.
- A clip picked in the timeline opens its lane and frames it; a strip segment opens its lane in place (Shift adds one) without moving the camera; a plain pick replaces the previously picked lane.
- Double-click, Enter or the row chevron keeps a lane open; several lanes can stay open.
- An open lane shows the clip's real nodes: **Slice** (the clip source) and **Target** (the clip output) frame Transform, Mask, Color, effects and operator groups, audio processing, keyframes and controls, which retain their existing editing tools.
- The **Composition › Clip** breadcrumb returns to Timeline with that clip expanded and focused.
- Nested compositions have an explicit **Open composition** inspector action; transitions use **Open body**.
- Viewing a transition never creates its body.
- The composition root lays out Media on the left, video strips followed by audio strips in timeline track order, and Video-Stack/Audio-Master plus Output on the right.
- All strips share a 1,600-unit time axis; simultaneous clips align vertically.
- Segment widths represent timeline duration exactly, with compact painting for dense cuts.
- Numbers and small Speed/Reverse/Freeze/Loop/Warp/Rule/Correction, linked-pair and nested-composition indicators summarize each piece.
- Rules highlight their member segments.
- Media cables bundle by source and track; rule relationships bundle by affected track.
- Clip-root graphs are unchanged.
- Strips and lane rows are fixed slots; saved manual positions remain presentation anchors for the other cards.
- **Arrange** restores the shared time axis, without changing clip timing or internal clip layouts.
- Open lanes insert temporary vertical space (rows stay tightly stacked, open lanes keep a full gap); dragging subtracts that display displacement before saving.
- Picks that open lanes keep the camera; only explicit folding moves it.
- The graph never writes executable timing by moving a card.
- Summary segments reuse the Media geometry, canvas painting and hit testing.
- Up to 128 segments per card have individual DOM buttons.
- Denser cards paint all segments and retain one roving keyboard target: Left/Right, Home/End and Page Up/Down browse segments, Enter/Space selects, and Shift preserves the timeline's additive-selection semantics.
- Pointer selection clears transient focus; keyboard focus remains visible.
- Worker canvas, viewport culling and the static base layer remain in use; there is no playhead subscription for projection. These are structural scaling safeguards, not measured browser latency or readability guarantees.

### Media, transitions and references

- Expanded clips replace reference-card cables with **Media piece → Source**, **image Output → Video track**, and **audio Output → Audio track**.
- Rule and transition relationships remain clip references, never image chains between neighbouring clips.
- Linked video/audio share one card and one media segment when they use the same source.
- Media opens with double-click, Enter or its chevron; selecting a source segment uses normal linked selection, including at low zoom.
- Transitions appear as selectable markers spanning their duration and offset at the cut and as a lane row between the outgoing and incoming clip.
- Selecting the marker, the row or the transition in the timeline selects and frames that row; **Open body** (inspector or double-click) remains explicit.
- The full projection keeps stable clip, transition and rule IDs, and agents still see the Slice → Speed → Place time chain; the lanes replace it only in the display.

### Ownership

- Embedded node, edge and group IDs are namespaced by clip.
- All interactions resolve that owner before calling the existing clip adapter; clip layouts remain clip-local and are translated only for display.
- Composition layout/folds remain in `compositionGraph.layout`.
- Multi-node placement validates affected owners before one history batch.
- Closed clips do not build processing graphs; open clips reuse the existing memoized clip projection.
- Inline previews start on demand and use the existing preview scheduler for their owning clip.
- One inspector column follows the selected node: a lane row and an open lane's **Slice** node edit Slice (In/Out), Speed/Reverse/Freeze/Loop/Warp and Place through the timeline actions, with linked audio and undo; other embedded nodes use the existing clip inspector.
- The clip root shows the same lane alone.
- Mapped transition timing remains read-only.
- Rules expose their existing status, member and creation controls.
