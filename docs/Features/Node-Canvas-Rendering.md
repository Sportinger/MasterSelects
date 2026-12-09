[Back to Nodes](./Node-Workspace.md)

# How the node canvas draws

For developers and agents. User docs: [The node canvas](./Node-Canvas.md) and [Previews on the cards](./Node-Previews.md).

Cards and cables are painted by a worker; the page itself only holds invisible hit targets. That keeps large graphs smooth while the video plays.

## Canvas layers

- Nodes, cables, plugs and animation curves are drawn on two viewport-sized Canvas 2D layers.
- Supported browsers transfer these to an OffscreenCanvas worker.
- The static layer changes only after graph/view changes; a separate animation layer updates at 30 Hz without per-frame React renders.
- Pointer changes reach the worker immediately and do not wait behind the decorative animation timer.
- Fitted system-font labels use a bounded, per-context cache, so pan/zoom frames reuse unchanged text clipping rather than repeatedly measuring every prefix.
- Group backgrounds remain full-size DOM rectangles behind these layers and follow the immediate visual transform.
- Zooming out exposes the complete background without waiting for a worker frame or revealing the edge of a cached bitmap.
- All canvas layers include a 256 CSS-pixel buffer on every side.
- Nearby nodes, cables and previews are prepared before they enter the viewport, covering newly exposed edges while the previous frame follows a pan or zoom gesture.
- The fixed workspace clips this buffer; each presented frame retains its logical viewport for accurate alignment with the interaction targets.
- Geometry outside the buffer is culled and backing stores are bounded to 4096 pixels per dimension and 8 million pixels per layer.
- Canvas dimensions never follow the full graph bounds.
- The worker rasterizes its 2D layers and preview atlas in software before handing one composed bitmap to the browser.
- This avoids GPU-backed Canvas 2D stalls on large, zoomed views, observed on Windows/AMD. Pointer movement still transforms the last complete bitmap immediately while the worker prepares the next frame; this changes only graph drawing, not the GPU effect renderer.

### DOM hit targets

- The original DOM retains hit targets, tooltips and keyboard navigation only in the viewport plus a 256 CSS-pixel margin.
- Node cards, cable hit paths and port grips outside that area are unmounted; crossing cables remain interactive even when both endpoint nodes are offscreen.
- The canvas still receives the complete graph.
- Visibility lists retain their identity until membership changes, avoiding DOM subtree reconciliation on every pan frame.
- Node/connection drags and focused node controls temporarily retain all targets to preserve pointer capture and keyboard navigation.
- A focused node exposes its keyboard focus styling; the inspector stays a regular DOM UI. Canvas mode omits duplicate SVG artwork and port-label DOM. Cable grips use flat HTML hit targets with the same reconnect, delete and keyboard actions; the SVG renderer remains the fallback.
- Port descriptions remain accessible and tooltips work with pointer, keyboard and touch.
- The background grid moves on a separate cached layer: pan offsets do not propagate through inherited CSS variables, so they trigger no descendant style recalculation.
- Worker startup/runtime failure replaces the transferred canvases with a main-thread software renderer; if Canvas 2D is unavailable, the DOM graph remains usable.
- Panning and zooming keep unchanged node-card props and connection callbacks stable, while spatial culling limits the canvas geometry that is drawn.
- Repeated pointer movement within one dock pane does not publish another layout update or write the persisted layout. This separates graph drawing from the editor's main thread; expensive video/effect rendering can still delay mouse event delivery.
- Preview sources remain lazy-loaded, but once available their synchronous work runs directly inside the scheduler's 2 ms tick budget.
- A single expensive job can exceed that cooperative budget; the scheduler then yields before starting another.
- Promise-based GPU readback stays asynchronous.
- Moving drawing to the worker does not move graph compilation or preview-value evaluation off the main thread.
- Context menus remain open across node/inspector selection changes.
- Menus render outside the canvas transform at a fixed screen-space width. Their search receives focus immediately; Escape, choosing an entry or an outside click closes the menu, and menu keystrokes stay out of editor shortcuts.

### Startup and fallback

- The worker acknowledges `initialized` as soon as its small 2D surfaces exist, before processing scene or paint work.
- The 5 s startup deadline waits only for that acknowledgement (a presented frame also proves initialization).
- After acknowledgement, only an explicit worker error or `failed` reply triggers software recovery; scene painting and preview backpressure have no failure deadline.
- A silently wedged, already initialized worker therefore requires reopening the panel.
- Worker-to-software recovery keeps canvas ownership throughout; only failure of both renderers enables the DOM fallback.
- For graphs above 256 cables, that fallback draws at most 256 viewport candidates, retains selected/hovered/dragged cables even outside the viewport, uses simple curves, and omits group-depth clipping and animated signals.
- Zooming/panning changes the candidates; the graph itself is unchanged.
- Software fallback validates its drawing operations with a synchronous one-pixel paint before scheduling a graph frame.
- A missing or incomplete 2D implementation therefore enables DOM immediately, without waiting for an animation frame.
- Genuine DOM mode mounts every card and port, keeps group headers interactive, and only culls cable paths by viewport (with the 256-cable cap applying exclusively to large graphs).
- Working canvas renderers retain deferred, viewport-filtered DOM hit targets; a worker-to-software swap never temporarily mounts the full SVG graph.

### Painting and culling

- Canvas painting indexes individual route legs and culls nodes, groups, plugs, branches and cables to the overscanned viewport.
- Cable coverage queries a shared group index per visible leg, then subdivides curves at cover/viewport boundaries instead of partitioning the complete group plane for every cable.
- Cubics retain their shape and nested cover opacity; endpoint groups remain excluded.
- Coverage is cached by cable identity and viewport.
- Static cards/cables stay on the base layer: hover, transport and signal animation update only the overlay once layout motion settles.
- The canvas starts before its DOM fallback is mounted; after presentation, existing viewport filtering and progressive mounting provide visible, focusable card targets.
- Only active cards mount their full controls.
- Unchanged projection values retain node/port identity across timeline edits, and stable event delegates preserve memoized cards.
- Cable occlusion uses one shared rectangle pool per scene and spatial queries at the current painted endpoints, including during drag and fold motion.
- Port and branch-target lookup are indexed; Avoid reuses the previous job when obstacle and endpoint geometry are unchanged. These are presentation caches, never saved project data.
- Closed workspaces still do no graph work.
- Performance targets require comparable browser measurements; these changes do not establish a measured latency guarantee.

## Motion

- Graph edits animate structural changes in the canvas: added nodes scale and fade in, removed nodes fade and shrink out, and new cables draw from output to input.
- The same animation applies to direct edits and agent edits.
- Hover, parameter, layout, and playback updates do not restart it.
- Reduced motion settings show the final graph immediately.
- Adding or removing nodes always fits the complete graph to the available canvas during its layout animation, including nodes arriving through internal or external agent tools and streamed node code. This also refits additions that already lie inside the current view.
- Adding, removing or reconnecting cables refits the resulting layout too, so later streamed connections do not leave outdated framing.
- Parameter edits do not reset manual navigation; a pointer or wheel gesture cancels a pending automatic fit.
- Group folding retains its own focus and restore behavior.
- When an agent opens or closes groups, the viewport follows the same animated bounds as the effect and color group outlines, without a separate camera lag or final catch-up jump.
- New nodes are framed during their placement animation.
- Manual pointer or wheel navigation releases the automatic camera follow.
- Showing and hiding the inspector slides it in or out in 200 ms with an ease-out curve. While it moves it lies over the canvas, and only its transform animates.
- The canvas changes size once per toggle, in the strip the inspector covers, so no per-frame canvas reallocation causes stutter or flicker (see [Linux/Mesa GPU](./Linux-Mesa-GPU.md)).
- A toggle in mid-slide reverses from the current position.
- With reduced motion enabled, the inspector switches immediately.

### Opening and closing groups

- Color, Flock, Face Cables and 3D Scene appear as colored groups.
- Drag the group header to move its entire contents, including nested groups.
- The separate arrow collapses or expands the group; **Focus** fits that group.
- Header text adapts to zoom and truncates when needed; frame width and header height never grow to accommodate text.
- Collapse state and layout are saved with the clip and restored when reopening the project.
- Collapse affects only presentation, never rendering or a saved bake.
- Collapsed effects and subgroups appear as regular node cards with typed ports and an expansion arrow beside the title, without an enclosing group frame.
- Groups start collapsed unless an explicit saved state opens them.
- Expanding one group smoothly fits its changing bounds.
- Collapsing it restores the zoom and position from immediately before that expansion, or fits the whole graph when no previous view was recorded.
- A short 220 ms transition moves cards, cables and surrounding nodes together.
- When groups open together, they build depth first from left to right: a group and all of its subgroups finish before the next group to its right starts. Within a group, cards appear one after another from left to right, and each cable draws in once both of its nodes are visible; group frames grow with the cards already shown.
- The next group starts as the last card of the previous one fades in. Closing reverses that sequence, and each group glides into its proxy.
- A slow frame delays later groups instead of letting them stack.
- The camera follows as one softly damped move and settles once at the end. Each step projects and lays out the intermediate hierarchy as an individual fold would: containing frames grow or shrink and surrounding nodes move along with them.
- Interrupted transitions continue from their current positions.
- Manual dragging stays direct, and reduced-motion preferences disable the transition.
- The toolbar's **Expand all / Collapse all** includes hidden and never-opened subgroups. Each action is one undo step.
- Zoom and pan continuously fit the currently displayed intermediate graph throughout the sequence, following its changing size instead of moving directly to the final bounds.
- Wheel zoom or a pointer gesture immediately takes control of the view again.
- Reduced motion makes the fit immediate too.

## Layout

- During construction, flow-layout groups arrange unconnected nodes side by side in a compact grid, sized from their card dimensions.
- Expanded child groups are arranged separately using their actual frame sizes, so a large unconnected subgroup cannot enlarge every loose card's grid cell. This separation also applies to a single loose card. Once connected, nodes return to the usual directed flow layout.
- Loose and connected nodes share one group origin, so old offsets or missing saved positions do not create empty space inside the group frame.
- Explicit manual positions inside the group stay fixed. Each addition reflows the outer chain so the growing group stays between Source on the left and Output on the right, moving Output outward as needed.
- All effect groups, including audio graphs, use the common flow layout.
- Color, Flock and scene groups use it too.
- Groups arrange nodes by data flow, recursively measure expanded subgroups, and move Clip Output after the effect.
- Added nodes and changed wiring participate in layout.
- Explicitly dragged internal node positions remain anchored.
- At the top level only, automatic placement wraps effect frames into additional rows when this reduces the longest side of the layout, aiming for a compact, roughly square arrangement. It uses the measured frame sizes and moves each effect as a whole; the node arrangement inside effects and nested groups is unchanged.
- Source and Clip Output remain at the sides.
- Manual group placement is preserved until **Arrange** or **Reset**.
- The **Compact** toolbar toggle enables or disables this wrapping immediately. Its state is saved per graph, supports undo, and is retained by **Arrange** and **Reset**; turning it off restores horizontal effect flow without rearranging effect interiors.
- Moving any card keeps the grouped arrangement as shown: the move anchors every current group member, so other cards and frames do not re-flow around the moved card.
- New nodes are still placed automatically, and ungrouped downstream stages such as Clip Output still follow a resized effect.
- A manually placed Clip Output that a re-flowing effect frame grows into moves right of the chain instead of pushing the frame below it.
- On either fold direction, the connected outer chain also reflows, leaving 100 graph units between Source, complete effect frames or cards, and Clip Output.
- Source stays in place; old outer anchors cannot leave expanded-sized gaps after closing.
- When a group expands into unrelated nodes or sibling groups, those objects move outside the complete frame, even when their old positions were manually placed.
- Sibling groups move as a unit; membership stays unchanged.
- Collapsing restores positions displaced by expansion, so surrounding nodes move closer again.
- A subsequent manual move replaces that automatic return position.
- **Arrange** explicitly sorts the visible group hierarchy and its connected outer chain again. It releases manual interior anchors, includes expanded subgroup sizes, and preserves graph connections and parameters. It is undoable and keeps the current viewport; use **Fit** to see the complete arrangement.
- Large banks of independent values use a compact grid.
- Staged folding reuses the prepared effect interiors instead of recompiling the effect for each subgroup; parameter or graph changes prepare a new subject.
- The bitmap keeps a stable compositing layer when a zoom or Fit completes, so Chromium does not leave the previous canvas scale behind the updated group frames.
- Adding an effect, including through the Effects panel, reflows its connected outer chain to make room.
- Removing an effect through the Effects panel or agent tools reflows the remaining chain from Source and discards the deleted group's cached placement.
- Removing the last effect brings Output back beside Source.
- Bypassing an effect collapses its group and its Effects inspector entry; enabling it again preserves the collapsed state.
- **Reset** arranges node positions again, clears manual canvas anchors and group offsets, and fits the resulting graph with the same bounds and zoom rules as **Fit**.

### Moving cards between groups

- Each group has a **lock** for outgoing membership changes.
- Unlock the source to drag a node into another expanded group or effect; the target may remain locked.
- Unlocking an enclosing effect also releases nodes in its nested groups.
- Frames stay fixed during the drag.
- On entry, incoming nodes find a free position using the full card/preview bounds, and the target frame expands to enclose them.
- Existing nodes retain their positions; ordinary moves within a group remain free.
- Within an effect, dropping into a subgroup changes its saved membership.
- Between compatible effect/scene owners, the node actually transfers to the target graph, including parameter values and supported effect keyframes.
- Internal links and unambiguous boundary connections to free inputs move with it.
- Existing target nodes and occupied inputs are preserved; unmatched connections stay disconnected.
- Core nodes such as Cable simulation can move too: an incomplete effect remains editable, saves normally, and pauses processing with a warning in its group header.
- Hover the warning for the missing connection.
- Repairing its wiring resumes it automatically, without changing the user's enable toggle.
- Corrupt wiring and incompatible runtimes are still rejected with an explanation.
- A transfer, its placement and parameter/keyframe ownership changes form one undo step.

## Cables

- Cable sections passing behind unrelated groups draw at 30% opacity under one frame, 15% under two, 7.5% under three, and halve again for each additional frame.
- Covered regions are cached independently of pan and zoom; cable paths are built once per paint and reused across depth layers.
- Wires that do not cross any covering frame use a single normal pass, and irrelevant depth clips are skipped.
- Flow signals follow the same depth fading.
- Covered sections cannot be hovered or clicked there.
- Wires belonging to a group retain their normal appearance and interaction inside that group.
- Short forward connections use the space between their ports without a backward loop.
- Obstacle routing may approach the final horizontal input stub vertically without taking an extra lap to face right beforehand.
- **Avoid** first checks simple lanes against card and group clearance before searching the grid.
- Backward links also participate in obstacle routing.
- Repeated waypoints and retraced straight runs are removed before corners are rounded.
- The toolbar's **Lines** button cycles the cable routing: **Curved** (the default bezier), **Angular** (orthogonal lanes with hard corners, with parallel links between the same cards bundled into very close adjacent lanes; animated and avoided routes stay orthogonal) and **Smart** (the same orthogonal lanes with rounded corners).
- Backward links in both orthogonal styles leave and enter horizontally and loop around their ports.
- Painting, flow signals, hover and click hit testing, and culling all use the same route.
- The choice is an editor preference that persists across sessions, not project data.
- **Avoid** is an independent toggle that routes cables around cards and unrelated expanded group frames, in every line style: Curved and Smart detours use rounded corners, Angular keeps hard corners.
- Routes run on a coarse orthogonal grid with a small clearance around each card, prefer few bends, and bundle cables from the same output into shared lanes.
- Angular parallel lanes are retained when a clear obstacle-avoiding path exists. They are computed in a worker once the layout settles (about 0.2 s for 700 cables), never per frame.
- Existing avoided routes follow animated endpoints while the worker recalculates, so graph updates do not flash a direct cable first.
- During a card drag, existing cable lanes move with their ports in real time; the obstacle search reruns after the drop.
- Groups containing an endpoint remain accessible; unrelated groups, including nested frames, are obstacles.
- Backward links also detour around such groups.
- Links without a clear path inside the search budget and hidden legacy DOM rendering keep direct routes, and so do facing ports closer than their two port stubs (a value card right before its consumer): a grid route there would double back in a loop.
- Avoid is an editor preference like the line style; a graph can also require it (`NodeGraph.cableRouting: 'avoid'`, used by the docs graph pictures) without changing the preference.
- Double-click a cable, or right-click it and choose **Add branch point here**, to split it at that position.
- One trunk then runs from the output to the point, and the connection continues from there.
- Drag the grip beside a point onto another input to add a branch; every connection leaving through one point shares a single output grip, so an output can fan out from any position instead of from the stack of grips beside its socket.
- Points can be split again (a double-click on a trunk inserts a point before the existing one) for as many levels as needed.
- Drag a point to move it; Shift-click or a right-drag marquee selects several points, which then move together.
- Double-click a point, press Delete, or use **Remove branch point** in its context menu to remove it: its cables continue from the previous point or the output.
- Right-clicking a cable also offers **Disconnect**.
- Branch points are presentation only: every connection still runs output to input, so rendering, export and undo of the graph itself are unchanged.
- Points are stored with the canvas layout, participate in undo and project saves, and are ignored while their connections are hidden by a collapsed group.
- The accessible DOM fallback renderer draws connections without branch points.

### Plugs and dragging

- Cable ends have colored semicircular **plugs** around their sockets, with grips outside the node card. They remain visible above cards, including collapsed groups; multiple links on a port have separate grips.
- Hovering a socket highlights only that socket; hovering a grip highlights its cable.
- A free socket shows a docked plug only while a new connection is being dragged.
- Plugs slide in and out on attachment and detachment, respecting the system's reduced-motion preference.
- Hovering an individual grip or its wire softly highlights only that cable and its two plugs, making fan-out links easy to distinguish.
- The highlight fades out on leave.
- While holding a cable over a compatible socket, a translucent docked plug previews the connection and the draft wire snaps to it.
- Moving away or over an incompatible port returns the plug to the pointer.
- The preview does not change the graph until the cable is released.
- Drag either grip of an existing cable to a compatible port to reconnect it.
- Releasing on empty canvas disconnects that cable; clicking without dragging does not.
- Dropping back on the original socket keeps the link, while Escape, interrupted pointer gestures and incompatible targets restore it.
- Required or locked links retain their existing domain restrictions.
- Keyboard-focus a connected plug and press Delete/Backspace to remove its cable; Enter/Space selects the link.
- Right-drag an input or output to empty canvas to open a searchable menu of compatible nodes.
- Choosing an entry creates and connects it in one undo step; opening or canceling the menu leaves existing cables untouched.
- Right-clicking a socket or pressing Shift+F10 on a focused socket opens the same menu.
- Choices respect the current graph runtime, direction, formats and adaptive Math variants.
- Root image and audio sockets offer effect instances; internal sockets offer supported operators and reusable compositions.

### Signal dots

- While playing or moving the timeline playhead, cables show two evenly spaced signal points from output to input. Their speed follows playback speed and the measured scrub speed: slow drags move them slowly, fast drags speed them up.
- Static arrows keep the direction readable while paused.
- Backward scrubbing and reverse playback keep that same data-flow direction.
- Motion stops after scrubbing settles or playback pauses; holding the playhead still does not keep it running.
- Disconnected cables and connection drafts have no moving signal.
- The points fade in within 100 ms when playback or scrubbing starts and fade out in place when it stops. Each point also fades and shrinks near both cable ends, so it never pops when it wraps back to the output. Their size grows with the canvas zoom within a readable 1.4-5 screen pixel range.
- Reduced-motion preferences disable the moving signal points.
- Hidden tabs and offscreen graph panels pause the overlay. This visualizes graph direction, not measured execution, cache misses or rebaking; saved/baked dependencies can still carry a signal. It does not change node state, rendering or export.

## Pointer, wheel and touch

- Mouse-wheel and trackpad scrolling zoom smoothly around the pointer.
- Zoom is continuous and exponential: the scroll distance determines the proportional change, including fine trackpad movements.
- Pixel, line and page wheel input are normalized, and short frame-based smoothing softens mouse-wheel notches.
- The zoom range is 5–240%, allowing a wider overview of large graphs; horizontal-only scrolling does not change zoom.
- Dragging, **Fit**, **Focus** and **Reset** interrupt any pending zoom animation.
- Reduced-motion preferences keep the same continuous zoom without smoothing.
- Right-dragging with a mouse draws a selection marquee after a short movement threshold and selects every intersecting node.
- A stationary right-click keeps the existing node/canvas context menu; the context-menu event following a completed marquee drag is suppressed.
- Chrome on Linux sends that event on press, before the drag is known: during a right-button gesture the menu is held and opens on release only if the pointer did not drag.
- Delete removes the whole selection, folders (collapsed node groups) included, as the folder's Delete Group does; a node that cannot be deleted from the clip graph (the source, the target) is named in the workspace message.
- Pressing a node card keeps the keyboard focus in the node canvas without a ring, so Delete removes the selected node, never the clip that is still selected in the timeline.
- The gesture uses pointer capture so selection continues outside the initial hit target.
- Touch and pen input do not enter this mouse-specific gesture.
- Pointer activation does not leave focus styling behind, while keyboard navigation retains the intentional `focus-visible` outline.
- On a touch screen, one finger on empty canvas pans and two fingers pinch-zoom around their midpoint; a finger that landed on a card but has not dragged it yet joins the pinch.
- Tapping a clip node opens that clip's lane.
- On a coarse pointer the toolbar shows **Add** (the add menu, at the middle of the canvas and aimed at the selected node) and **Delete** (removes the selection like the Delete key), because right-click and the Delete key are out of reach there.
- Dragging a node parameter's value moves it by at most one parameter step per pixel (Shift ×10, Ctrl ×0.1).
- A value far smaller than its allowed range stays controllable: Yarn Profile's Radius of 0.03, allowed from 0 to 10, grows by 0.001 per pixel instead of jumping to about 0.3 on a short drag.
- The narrow handle beside the right inspector hides or restores it, giving the graph the full panel width.
- Pointer interaction does not leave a blue focus ring on editor controls; keyboard Tab navigation still shows focus.
