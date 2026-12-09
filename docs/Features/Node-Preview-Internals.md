[Back to Nodes](./Node-Workspace.md)

# How card previews work inside

For developers and agents. User docs: [Previews on the cards](./Node-Previews.md).

A preview borrows what the renderer already made. It never starts an analysis or a bake, and it gives way to video playback.

## Card previews

- Previews are enabled by default.
- The small viewer button on each card toggles that node; **Previews** in the toolbar switches every node viewer off or on together, including hidden nodes.
- Newly revealed nodes inherit the global setting.
- During fold animations, existing thumbnails remain visible while new preview requests pause; they resume at the current timeline time when the layout settles.
- Intermediate fold layouts are computed as each group starts.
- The main thread sends one layout per fold step; the canvas worker eases cards, cables and plugs between steps at display rate, so motion needs no per-frame React or scene work.
- Dragging a card works the same way: pointer moves only send an offset for the dragged cards (and their cable ends and plugs) to the canvas worker, and the canvas owns the pointer capture.
- React, scene building and placement run once, on release.
- In the DOM fallback, and before a canvas paints, cards move in React.
- Moving an effect-internal card writes only its layout: the render plan cache ignores card positions, so a move neither recompiles the effect nor clears cached frames.
- Clicking or dragging the already selected card does not reselect it.
- In canvas mode each card is a single focusable hit target. Its ports, buttons, plug grips and inline editors mount only while the card is active: under the pointer (tracked geometrically, so it also works during a captured connection drag), selected, or focused.
- Activation keeps the same card element, so focus and pointer capture survive it.
- Selection changes and connection drafts reach only the cards they affect.
- A top-level effect card move replaces only the stored layout map, and previews treat such layout-only edits as presentation, so a drop neither recompiles, re-renders previews nor clears cached frames.
- Clip updates serialize the timeline for transition maintenance only when a changed clip takes part in a transition; before, every clip edit revalidated every effect graph.
- Active cards also stay mounted while other hit targets mount in batches, so a focused or captured card never loses focus mid-batch.
- Moving views keep full resolution and every detail.
- Node cards and repeated plug shapes are cached as bitmaps at or above the current pixel scale and redrawn only when their content changes or the zoom needs a sharper bitmap; overview levels keep zoom-in headroom and zooming out reuses a card bitmap for up to one octave, so a fast wheel zoom does not re-rasterize every card.
- While a wheel zoom animates, invisible DOM hit targets keep their membership and update once it settles; cables are stroked in shared batches, and far overviews draw them slightly thinner.
- Below 75 % zoom card titles are drawn larger (up to three lines) over the whole card text band, also on folded folders, so an overview stays readable.
- Card hit targets return in small batches after a fold.
- In canvas mode, cable hover, click and context menu use a geometry index instead of per-cable DOM paths: the segment between two pointer samples is tested, so fast sweeps highlight every cable they cross, and pressing on a cable still pans the view.
- Hover highlights are drawn on the worker overlay without rebuilding the scene.
- Wires behind unrelated groups stay dimmed and cannot be selected. This affects only the node canvas, never the video preview or export quality.
- After switching all viewers off, individual node viewers can be enabled again.
- Output selectors switch the viewed port.
- Preferences are saved on the owning clip and survive project/history round trips.
- Portrait, landscape and square images retain their aspect ratio.
- Placement resolves collisions using the complete card size, including the preview; this also applies when adding nodes to existing graphs.
- Color viewer choices follow the saved node between Color and Nodes and remain separate for each color version.
- Flock viewers show evaluated parameters, scalar values or a bounded sample of already simulated particles.
- Old particle samples are marked stale.
- Scene previews show the shared rendered Flock scene, not an independent render of each branch.
- Opening a viewer never advances the simulation or starts missing audio analysis; unavailable outputs are identified explicitly.
- Manual internal positions remain anchored until Arrange or Reset.
- Automatic folding, surrounding-node displacement, output following, staggered animation and continuous fit are shared rules for every group, rather than per-effect implementations.
- Color input, individual correctors, color output, effects, masks and clip output tap the render pipeline.
- Neutral and bypassed correctors display their passed-through image.
- The native scene supplies its shared rendered result.
- Saved tracking, calibrated depth, face/depth/cable geometry and animation curves have data viewers; scene nodes show UVs, texture, material tint/opacity, local/world geometry, and camera/light values.
- Geometry previews are wireframes, not additional scene renders.
- Missing data is identified explicitly: opening a viewer never runs analysis or rebakes.
- Raw inference depth is not retained by existing bakes, and the realtime color graph does not evaluate its structural key ports; these ports report unavailable output.
- Source cards borrow the decoded video frame, the renderer's lazy image element or the text/solid canvas. Sources that exist only as a rendered layer (compositions, shapes, proxy playback) are tapped in the compositor before their effects (stage `source:<clipId>`).
- Thumbnails leave the GPU through one small atlas: a GPU canvas transfer, or a buffer readback on Linux (see [Linux/Mesa GPU](./Linux-Mesa-GPU.md)). Startup, render and readback failures appear on the card and in the `NodePreviewTextureTap` log.
- Local image-operator graphs use the same fused compiler plan for rendering and node previews.
- A visible viewer requests its exact node port; image, RGB, alpha, scalar and vector intermediates are lowered through the canonical image IR and captured by the existing GPU preview tap.
- Per-pixel intermediates therefore show their real result rather than the full source or final effect output.
- Uniform numeric inputs remain readable beside that image.
- No preview pipeline or materialized intermediate is created while its viewer is off, and preview shaders are cached per GPU device with bounded lifetime and device-loss/HMR handling.

### Numbers on cards

- Numeric and text viewers, including math symbols and sampled port values, draw directly in the worker canvas without thumbnail generation or atlas tiles.
- Editable values retain transparent DOM interaction targets; their controls become visible during editing or keyboard focus.
- Numeric jobs do not wait for image-preview readbacks.
- Unchanged image effects share a validated preview graph and cached scalar results across their visible ports. Panning, folding and texture-preview retries reuse those results; parameter, graph and animated sample changes invalidate them.



### Scheduling and budgets

- A third viewport-sized OffscreenCanvas layer draws previews without per-frame React updates.
- A shared atlas has a 32 MiB ceiling and packs 128, 512 or 2048 thumbnails depending on the initial zoom and later enlargement.
- Atlas enlargement copies existing tiles before releasing the old atlas (temporarily up to 64 MiB); zooming out does not downsample cached images.
- Images are closed after rasterization.
- One scheduler limits work to two concurrent producers, 2 million thumbnail pixels/second and a 2 ms synchronous dispatch budget.
- GPU copies share one same-device atlas, without full-resolution readback or per-node canvases.
- Compressed geometry is sampled in one additional lazy worker. Both worker delivery and data jobs have watchdogs.
- Only visible viewers request work.
- Hidden panels/tabs, collapsed contents and export pause requests.
- Tiny viewers below 32 screen pixels retain their last image; larger viewers refresh at up to 12 Hz (5 Hz at overview zoom, 3 Hz in the software fallback).
- Paused unchanged outputs reuse cached pixels.
- A viewer whose stage produces no output retries with exponential backoff and rests after three misses until the playhead, an edit or the graph changes, so an unrenderable stage cannot keep the paused render loop awake.
- Continuous playback accepts bounded asynchronous latency; edits and seeks discard obsolete results.
- Pan and zoom reuse existing atlas pixels.
- Previews that scroll out of view keep their completed or miss state, so moving them back into view neither re-renders cached pixels nor restarts their retry budget; only images the atlas evicted for capacity are requested again.
- Zooming into a higher resolution tier (half-octave steps up to 256 px) re-renders a paused viewer once at that size; zooming out keeps the sharper image. These are bounded preview costs; expensive processing in the editor's main render path still affects frame time.
- Timeline playback shares the GPU process with the video preview, so the graph yields to it while playing.
- Image viewers share a budget of about 24 renders per second across all visible image previews, capped at the idle rates above.
- Number readouts refresh at 10 Hz.
- Readouts whose value cannot change during playback keep their last sample; that includes pure value, math, vector and conversion nodes fed only by constants that are not keyframed.
- The canvas worker draws at 15 Hz during playback and sends each layer only when it changed: static cards and cables with their overscan, then thumbnails and signal flow cropped to the viewport.
- **Signals** in the toolbar hides the dots that flow along cables during playback; scrubbing still shows them.
- The choice is an editor preference.

## Tests

- The isolated `/tests/browser/node-previews-probe.html` page exercises color stages, portrait aspect ratio, toggles and large graphs without modifying an editor project.
- Append `?software` to exercise main-thread canvas fallback.
- Unit regressions cover scheduling/fairness, resource cleanup, atlas limits, stage geometry and placement.

## Debugging

- For development profiling, `measure-node-graph-interaction` on the authenticated debug bridge performs a bounded pan and restores the viewport. It reports main-thread frame gaps alongside worker drawing time, so a smooth worker is not mistaken for smooth mouse handling. It does not edit nodes or timeline data.
- The result includes mounted node, cable, plug and edge-layer DOM counts.
- With the canvas renderer active, `hideEdgeDom: true` temporarily hides the SVG cable/plug interaction layers while keeping canvas cables visible; their inline display styles are restored after the run.
- `measureHitTesting: true` additionally times `elementFromPoint` after each pan step, including any style/layout flush. This is a synthetic isolation probe, not a native pointer-latency measurement; hidden SVG elements remain mounted.
- Compare repeated runs at the same zoom, viewport, effect, playback state and preview setting.
- `hideNodeDom: true` similarly isolates the transparent node-card layer (separate value controls remain mounted).
- The probe records viewport size/transform and the profiled React child-subtree's render time and commit count. This excludes the parent canvas component's own work, other panels, and commit/layout costs.
- Worker samples expose base, animation and preview paint timings; composition and bitmap-transfer overhead remains in the total worker paint time.
- Preview producer samples separately count synchronous calls, cumulative CPU time and maximum job time, including work that previously escaped the scheduler through microtasks.
- The local development page `/tests/browser/node-effect-performance.html` compares Exposure and Holo against their original registered shaders using synthetic pixels at 1080p and 4K. It warms pipelines, alternates execution order, uses GPU timestamp queries when available, and checks output pixels.
- A separate CPU measurement exercises the real fullscreen `EffectsPipeline.applyEffects` for Holo with stable graphs and no preview requests.
- Exposure is excluded from that CPU test because the editor normally fuses it into the compositor.
- Downloadable JSON keeps GPU execution and CPU preparation separate; these measurements do not represent whole-editor playback or decode performance.

### Timing measures

- DEV builds expose User Timing measures through `performance.getEntriesByType('measure').filter(entry => entry.name.startsWith('ms-node:'))`.
- Start marks are cleared after each measurement; measures remain available until the caller clears them.
- All timing/count recording is guarded by `import.meta.env.DEV`.

| Measure suffix (all prefixed `ms-node:`) | Meaning |
| --- | --- |
| `composition-projection`, `track-ports`, `embedding`, `structural-sharing`, `expansion-layout` | Projection stages, complete value comparison/reuse, and expanded-clip spacing. |
| `placement`, `workspace-placement`, `placement-reconcile`, `placement-compact` | Canvas placement, workspace placement, clip reconciliation, and explicit Compact changes. Nested measures overlap; do not sum them. |
| `group-bounds`, `fold-bookkeeping` | Group geometry and fold-keyframe preparation. |
| `connection-plugs`, `routing-bundles`, `routing-endpoints`, `routing-angular` | Indexed sockets, branch resolution, endpoint routing, and angular lanes. |
| `routing-geometry`, `routing-avoid` | Avoid job preparation/cache comparison and actual routing computation. `routing-avoid.detail.backend` identifies worker/main fallback. |
| `routing-paths` | Aggregate curve/Smart/angular path cache-miss computation per painted frame; `detail.count` and `detail.styles` identify routes computed. Cache hits do not contribute. |
| `scene-build`, `renderer-dispatch`, `renderer-paint`, `renderer-present` | Scene serialization preparation, synchronous scene/view message dispatch, base-changing painter frames, and worker bitmap presentation. Dispatch detail identifies message type; paint detail identifies backend. |
| `react-commit`, `card-renders` | React Profiler render duration and zero-duration count diagnostic. `card-renders.detail` contains `commit` and `count` (render attempts since the prior canvas commit, including DEV retries). |

- Worker routing/path/paint durations are relayed onto the window performance timeline when their replies arrive; their duration is measured in the worker, while their window start/end positions are synthetic.
- Renderer paint includes worker update, draw and bitmap composition, or the software draw call.
- Playback overlay-only frames are not recorded as base paints.
- Clear measures before each baseline scenario; existing composition counters and `nodeCanvasProfile` remain available.
- Additional DEV User Timing measures (both worker and software, reported on `window.performance`): `ms-node:paint-edges` covers visible route preparation and batched strokes (`detail.count`: painted cables); `ms-node:paint-covers` is the coverage-query/subdivision subset of that time (`count`: visible route pieces, including cache hits); `ms-node:paint-nodes` covers visible card sprites, text and card paint (`count`: cards); `ms-node:paint-overlay` covers signal/hover/curve overlay paint (`count`: viewport candidate cables).
- Each has `detail.backend`.
- Worker durations are relayed on frame presentation, so their synthetic start times describe cost rather than cross-thread chronology. These measures overlap: do not sum `paint-covers` with `paint-edges`.
- All timing calls are guarded by `import.meta.env.DEV`.
