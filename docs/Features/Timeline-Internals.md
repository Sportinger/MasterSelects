[Back to Timeline](./Timeline.md)

# Timeline internals

For developers and agents. User docs: [Timeline](./Timeline.md), [Tracks](./Timeline-Tracks.md) and [Play, zoom and mark](./Timeline-Navigation.md). Edits, clip types and multicam: [Timeline edits: inside](./Timeline-Edit-Internals.md).

## Store architecture

The timeline store in `src/stores/timeline/index.ts` combines modular slices plus utility modules:

- `trackSlice`
- `clipSlice`
- `textClipSlice`
- `solidClipSlice`
- `mathSceneClipSlice`
- `motionClipSlice`
- `meshClipSlice`
- `cameraClipSlice`
- `splatEffectorClipSlice`
- `clipEffectSlice`
- `colorCorrectionSlice`
- `linkedGroupSlice`
- `downloadClipSlice`
- `audioEditSlice`
- `videoBakeSlice`
- `toolSlice`
- `editOperations`
- `playbackSlice`
- `ramPreviewSlice`
- `proxyCacheSlice`
- `selectionSlice`
- `keyframeSlice`
- `maskSlice`
- `markerSlice`
- `transitionSlice`
- `nodeGraphSlice`
- `clipboardSlice`
- `aiActionFeedbackSlice`

Utility modules:

- `positioningUtils`
- `serializationUtils`

Important guard:

- `timelineSessionId` is incremented when the timeline is cleared or reloaded so stale async callbacks do not write back into the wrong session.

## Component structure

Core timeline components live in `src/components/timeline/`:

- `Timeline.tsx` orchestrates the full timeline.
- `TimelineTrack.tsx` renders track rows and property lanes.
- `TimelineHeader.tsx` renders track headers and property controls.
- `TimelineClipCanvas.tsx` renders passive clip bodies, thumbnails, waveforms, spectrograms, labels, and canvas-only passive decorations.
- `ClipInteractionShell` modules render active clip affordances such as trim/fade handles, keyframe ticks, region controls, and context-menu shells.
- `TimelineKeyframes.tsx` renders keyframe diamonds in track lanes.
- `CurveEditor.tsx` and `CurveEditorHeader.tsx` handle curve editing.
- `TimelineControls.tsx`, `TimelineRuler.tsx`, and `TimelineNavigator.tsx` handle navigation and toolbar controls.
- `SlotGrid.tsx` and `MiniTimeline.tsx` handle slot-grid mode.
- `PickWhip.tsx`, `ParentChildLink.tsx`, and `PhysicsCable.tsx` handle parenting visuals.

The main hooks are `useClipDrag`, `useClipTrim`, `useClipFade`, `useTimelineKeyboard`, `useTimelineZoom`, `useExternalDrop`, `useTransitionDrop`, `usePickWhipDrag`, `useMarqueeSelection`, `usePlayheadDrag`, `usePlayheadSnap`, `useMarkerDrag`, `usePlaybackLoop`, `useLayerSync`, and `useAutoFeatures`. `EditorPlaybackRuntimeHost` mounts the shared playback loop at the editor-shell level so changing dock layouts does not unmount the composition clock.

## Compact mode

The toolbar choice is remembered per browser. The timeline settings panel overlays the tracks; a click outside or Escape closes it, and the editing tools stay on the left of the ruler. The slim square-cornered master level bar sits flush against the browser’s left edge, at two-thirds its former width. Playback and the current time / duration display live below the [Preview](./Preview.md); proxy playback is under **Timeline settings → View → Proxy**.

## Large compositions

Switching open composition tabs in a repository project restores only the target timeline from the installed content projection. Connected media and other panels retain their state; navigation does not reopen project journals or rebind the full media library. Each composition keeps its own playhead, zoom, and horizontal scroll position. Nested cycle detection starts at the destination composition, so returning from a deeply nested child restores its content instead of incorrectly suppressing it as a cycle. Revision checkout still restores the complete project.

Track rows mount within the vertical viewport with overscan, including sections with eight or fewer tracks: even a short track list can extend beyond a small timeline panel. Offscreen rows retain their scroll geometry, and active drag, trim, fade, resize and composition-switch gestures keep their affected rows mounted. Stable interaction callbacks and selective header subscriptions avoid rebuilding unrelated rows during scrubbing. Property selection and video warmup queries reuse indexed timeline data. Large native HUDs remain ordinary editable clips and nested compositions.

Scrolling prepares waveform columns only for clips intersecting the canvas viewport and its overscan, and worker eligibility checks the same canvas bounds. Columns are cached by their immutable source data, so new UI clip projections and resizing within the same channel layout can reuse them; the cache retains a bounded set of trim/display variants per source. Trims, zoom, channel layout, source analysis and waveform edits invalidate those columns. Dashed nested-composition outlines generate paths only across the canvas window, keeping long camera compositions responsive at high timeline zoom without adding borders at viewport edges.

The main-thread waveform painter also reuses unchanged waveform rasters during selection, hover, and other UI redraws. Its runtime-only LRU is capped at 32 MB and 512 entries; eviction immediately releases backing pixels. Canvases stay below 4096 pixels per dimension, with the existing Linux/Mesa software canvas policy and direct painting fallback for oversized or unsupported surfaces.

Cached waveforms appear immediately; missing source analysis loads progressively. A canvas that has already painted on the main thread retains that backend as more waveforms arrive, preserving the visible image instead of replacing it for a worker startup. Canvases eligible for worker rendering on mount still use the worker.

Dense keyframe rows share an immutable per-clip segment index: drawing rotation-path badges does not filter and sort the full solve for every diamond. Selection, outgoing rotation modes and the last keyframe's incoming easing target keep their existing behavior. Individual keyframe elements still have a mount/paint cost when all are visible.

Generated graphics without audio do not allocate silent composition mixdowns or media decoders. Generated-canvas, motion and mask resources have explicit cleanup and bounded reuse. These changes reduce idle work and memory pressure; decoding and compositing many simultaneously visible layers still have a real cost.

Restore batching, nested-keyframe publication, tracking-metadata cloning, and track interaction helpers have separate owners. The restore buffer keeps 128-clip batches and supports updates both before and after a batch is published. Terrain connectors resolve their animated stroke through the shared layer binding path for both top-level and nested compositions.

## Track types

### Video Tracks

- Hold video, image, Lottie, Rive, text, solid, motion shape, mesh, composition, camera, and splat-effector clips.
- Default layout starts with `Video 2` above `Video 1`.

### Audio Tracks

- Hold audio-only clips and audio-linked companions for video clips.
- Waveforms support compact, detailed, and spectral timeline display modes.
- Volume keyframe rows and inline curve axes display gain in dB: unity is `0.0 dB`, half gain is `-6.0 dB`, and silence is `-∞ dB`. Stored keyframes and curve geometry still use linear gain; opacity and scale retain percentage labels.
- Audio Focus mode expands audio lanes and compacts video lanes without switching to a separate editor window.
- Linked audio follows video movement unless moved independently with `Alt` drag. `Alt` moves only the clip you drag, even when its partner is selected too; with several linked pairs selected it moves their pictures or their sounds, whichever side you drag.
- Default layout includes one audio track named `Audio`.

## Track management

```ts
addTrack()          // Create a video or audio track
removeTrack()       // Delete a track and its clips
renameTrack()       // Rename on double-click
setTrackHeight()    // Resize a single track
scaleTracksOfType() // Resize all tracks of the same type together
setTrackLocked()    // Lock or unlock timeline editing for a track
setTrackParent()    // Parent tracks with cycle detection
getTrackChildren()  // Query child tracks
reorderTrack()      // Move a track with all its clips within its section
```

To move a track with all its clips, hold the pointer on its header for about a
third of a second (the header dims), then drag it up or down; a line shows where
it lands, video among video tracks and audio among audio tracks. The ⋮ grip at
the left edge starts the same drag without waiting. Clicks, quick drags and the
header's buttons keep their normal behavior, and locked tracks do not move.

## Track height

- Track height clamps to 20-600 px.
- Curve editors clamp to 80-600 px.
- Expanded track height depends on the selected clip, visible property rows, and open curve editors.
- Drag a track's bottom border to resize that track. The handle straddles the
  border in both the header and the lane, and works with mouse, pen, and touch;
  its grab area widens from 8 px to 14 px on coarse pointers.
- Shift + wheel over a track header resizes that one track; Alt + wheel scales
  every track of the same type together.
- On touch, a one-finger vertical drag anywhere else in the track-header column
  scales the whole section. That gesture explicitly ignores pointers that start
  on a resize handle, so the two never fire at once — the handle is a deliberate
  target and owns its pointer.

## Track and clip colors

- Clip titles and passive status badges render as a lightweight DOM chrome
  above `TimelineClipCanvas`, clamped to the visible clip span while
  scrolling/zooming. The canvas still owns clip bodies, thumbnails, waveforms,
  spectrograms, and passive analysis/progress visuals.
- When no thumbnail bitmap is available, clip chrome centers a height-scaled
  white outline pictogram in the currently visible clip span. Hidden track
  colors fall back to neutral gray, so every visible clip remains identifiable.
- **Invariant — never perturb the clip previsualization:** the clip body preview
  (waveform, spectrogram, MIDI note bars, thumbnail) is the primary way a clip is
  read at a glance and must stay unobstructed. Any clip whose body already
  canvas-draws its own preview MUST NOT also render a type-icon pictogram overlay
  on top of it — the overlay is redundant clutter that hurts legibility.
  Currently this suppresses the icon for `midi` and `audio` clips (see
  `showIcon` in `timelineClipCanvasChromeOverlays.ts`). This rule applies to
  any clip type with a body preview. Do not add badges, icons, or
  chrome that sit over the previsualization area.
- A single resolver, `getTimelineTrackColor()` (`src/components/timeline/trackColor.ts`),
  is the source of truth for a track's color. Precedence: a user-picked
  **label color** wins; otherwise a **per-type default** applies; otherwise the
  generic `#303030`.
- **MIDI identity:** MIDI tracks with no custom label color resolve to
  `MIDI_TRACK_COLOR` (`#3a4050`), which must stay in sync with the `--midi-color`
  token in `src/styles/tokens.css`. The token also drives the MIDI **track-header**
  tint (`TimelineHeader` `defaultTintClass` + `.track-header.midi.midi-default-tint`
  in `TimelineTracks.css`). Keep header and clip in sync from these two anchors.
- **Pitfall (issue #259 / #228 fallout):** clip **bodies** are painted by the
  **canvas** renderer (`TimelineClipCanvas`) using the color from
  `getTimelineTrackColor()`. Per-type clip colors are resolved through
  `getTimelineTrackColor()` rather than `.timeline-clip.*` CSS. Any per-type
  clip color (like MIDI's) must live in `getTimelineTrackColor()`.

## Track controls

Each track header exposes:

- Lock for both track types; locked tracks block timeline edits such as move, trim, split, delete, keyframe edits, and dropping new clips.
- Right-click opens a track-header context menu with `Add Video Track`, `Add Audio Track`, `Add MIDI Track`, `Add Score Track`, `Duplicate Track`, the [track group](./Track-Groups.md) commands, `Track Color`, and `Delete`.

Soloing multiple tracks is supported. Non-solo tracks dim visually when any solo state is active.

Tracks can be folded into named, nestable [track groups](./Track-Groups.md) (`Ctrl+G`, `Ctrl+Shift+G`); a group header carries its own eye, mute, solo and lock, which combine with the switches of its tracks.

Audio and MIDI tracks share one audible solo group: soloing a MIDI track silences non-soloed audio tracks and vice versa (both during playback and export), and the non-soloed tracks of either type dim in the timeline. Video solo stays an independent, visual-only group. An active solo button on an audio/MIDI track shows a filled amber chip so the soloed state is obvious.

### Track Header Context Menu

- The header menu adds tracks, not clips. Math Scene and Motion Shape clips come from **Add Layer** (right-click empty track space) or from the Media panel add/context menu, dragged to a video track.
- `Duplicate Track` currently creates a new empty track of the same type.
- `Delete` is blocked for the last remaining track of that type.
- Deleting a populated track shows the affected clip count in the menu label/tooltip.

## Keyframe lanes

- Expanded track headers show a flat list of property rows, not nested folders.
- Property row labels are single-line with ellipsis so long effect, mask, and generated-source labels do not collide with keyframe controls or values.
- The current clip's keyframes decide which rows are visible.
- The UI hides `rotation.x`, `rotation.y`, `position.z`, and `scale.z` for 2D clips.
- Camera clips and native-render gaussian splats keep the camera-style property model visible.
- Numeric effect parameters appear as `effect.{effectId}.{paramName}` lanes.
- Vector animation state changes appear as `lottieState.{stateMachine}` lanes; state-machine inputs appear as `lottieInput.{stateMachine}.{input}` lanes. Rive Data Binding values appear as `riveData.{property}` lanes.
- Motion shape numeric lanes use registry paths such as `shape.size.w` and `appearance.{id}.stroke.width`.
- Audio EQ lanes sort `volume` and the band parameters first.

### Curve Editor

- The curve editor shows Bezier curves, auto-scales the value axis, and scales the curve height with `Shift+wheel` over the Graph list.

## Playback and zoom

The toolbar and wheel gestures drive playback and navigation:

- Stop returns the playhead to the In point when one is set; otherwise it returns to timeline start.
- Pause and Stop freeze playing timeline videos in the same task, before the next (possibly slow, e.g. 4K) render. The playhead keeps the stop position and is not moved afterwards; the frozen video element is seeked frame-exactly to the playhead's frame (`vf_stop_resync` in the VF pipeline), because after playback the frame it shows can be one off its `currentTime` and the wall clock. The paused state read right after a pause therefore stays valid, and the preview ends on the playhead's frame.
- Markers can be turned into `Stop Marker`s that automatically pause playback when crossed.
- Marker MIDI bindings support `Jump To Marker`, `Play From Marker`, and `Jump To Marker And Stop`.
- Left/Right arrows step frame by frame at the composition frame rate, from the frame shown at the playhead to the start of the neighbouring frame (shared with the Preview transport's Previous/Next frame).
- The ruler is a stack of independent **ruler lanes** (Time / Timecode / Frames / Bars+Beats / Tempo) toggled from the **Rulers** checklist next to the View dropdown; each lane keeps a fixed format and only its tick density adapts to zoom (no frame↔time crossfade). Bars+Beats is projected through a per-composition TempoMap. Clicking a lane marks it active (highlighted). See [Timeline Rulers](./Timeline-Rulers.md).
- The timeline **body** lane grid (behind clips, distinct from the ruler) still uses the active composition frame rate at deep zoom: the base time grid crossfades out while frame-accurate grid lines fade in with zoom.
- Unselected clips keep persistent white edge brackets: each vertical edge has short top and bottom caps that fade inward, so adjacent clips form a visible `][` cut marker without obscuring thumbnails or waveforms. Selected clips retain the complete white outline.
- **Clip colors:** right-click a clip → **Label Color** colors that clip and the other selected clips themselves, independent of their media files, so two clips of one file (or two adjustment layers) can carry different colors; **None** removes it. The clip color overrides the track color of the clip body in both timeline painters, is saved with the project (`labelColor` on the clip) and undoes in one step. The media panel's label color stays a property of the media file.
- **Color groups of adjustment layers:** adjustment layers with the same clip color on the same track form a group. Their grade (Color tab) and their effect stack (Effects tab: add, change, bypass, remove, reorder) are shared, so a change on one applies to all; both tabs show how many layers share it. Keyframes on effect parameters stay per clip. For a single-clip extra, put an adjustment layer on another track above; uncolored layers stay independent. Clip colors and grade modes of adjustment, motion and other nested clips survive project reload (`createRestoredNestedClipCommon`).
- Track lanes outside the visible timeline section release their canvas and clip renderers and keep only their height (`TimelineTrackViewport`). Visibility comes from an IntersectionObserver and is checked against the lane's live geometry when it mounts, before a lane is released, and once a second while it is released, so a missed observer event can no longer leave a lane on screen as an empty grey band without clips or frame lines.
- `Alt+Scroll` or `Ctrl+Scroll` zooms the timeline around the mouse pointer by default; **Edit → Settings... → General → Timeline → Zoom Anchor** can switch the anchor to the playhead. While zooming in near either lane edge, a magnetic 48 px edge zone preserves the corresponding visible time boundary so the nearby beginning or end is not pushed offscreen. Timeline zoom remains contained behind the dedicated navigator instead of exposing a second native panel scrollbar. Faster wheel gestures use larger zoom steps.
- Zooming stays fluid in large projects (measured on a 950-clip, 113-minute multicam show): wheel zoom applies at most one store update per frame; while the zoom changes and for 160 ms after (`useTimelineZoomActivity`), waveforms reuse their previous raster moved and stretched to the new range and are repainted sharp once the zoom settles, per-clip icon chrome is hidden, and thumbnail and audio artifact warm-ups wait. Waveform columns and rasters are computed at quarter-octave widths, so small zoom steps reuse them; the raster cache keeps one entry per clip, so multicam pieces of one source no longer evict each other on every paint. A refused thumbnail decode waits 500 ms before it is asked again.
- Timeline thumbnails look up only the seconds a clip needs (a sorted index per source and a binary search), and a missing frame is replaced by the nearest drawable one within a few slots (at least 30 s), otherwise a placeholder. Copying and sorting every stored frame of a two-hour camera file for each of hundreds of clips made each zoom step take about a sixth of a second.
- When you open a local folder project with browser file access, MasterSelects keeps a second copy of the timeline previews in `Cache/TimelineThumbnails`. Keep that folder with the project when moving it. Each `.mst` file holds JPEGs and a time index for one source. These images may show private footage. The editor checks the version, source identity and SHA-256 checksum before filling missing seconds in IndexedDB. A fresh browser profile can reuse them after you grant folder access. Original media and playback proxies are still required for playback.
- Existing browser previews migrate when a source loads. Newly generated previews are written when generation finishes. Read-only projects can read the cache. Browser-only projects still use browser storage. A missing, outdated or damaged cache falls back to the browser or normal generation. The limit per file is 128 MiB and 100,000 frames. Regenerating a source explicitly clears its old cache in a writable folder.
- Vertical scroll snaps to track boundaries. The timeline frame and section viewports cannot acquire a second native browser scroll offset through focus or `scrollIntoView`; only the editor’s section scrolling and navigator move the tracks. This keeps track headers, clip hit testing and the ruler aligned after panel/layout changes.
- `Ctrl+Shift+Scroll` or `Cmd+Shift+Scroll` toggles slot-grid view.
- The toolbar also exposes a dedicated slot-grid toggle button that flips between timeline bars and the 12x4 grid icon.
- The Navigation/Marking tool flyout exposes Marker, In Point, and Out Point commands for the current playhead position.
- During playback, the playhead position is applied as a direct compositor transform on every animation frame. Its triangular head and theme-defined line shadow remain visible instead of being clipped to the two-pixel line box.
- The running clock updates the time display and playhead without rebuilding the timeline's editing controls, track headers, waveforms, or clip rows. Auto-scroll follows the clock directly; editing shortcuts and pointer actions sample the current playback position when invoked. During scrubbing, the playhead follows pointer positions directly while layer updates are combined into one update per animation frame. Marker hover updates pause during the drag so mouse movement does not rebuild the editor. Pausing, releasing the playhead, and content edits refresh the editing view.

The timeline navigator below the tracks provides the same scroll and zoom control in a dedicated bar. Releasing its scroll thumb or zoom handles never falls through to the track's click-to-jump action.

## Editing details

Right-button scrubbing scrolls the viewport at either edge and follows its current scroll offset. A clip dragged to another track moves freely in time with the same snapping, resistance, overwrite rules and frame grid as on its own track; while snapping is active its old start time is one more snap point (`withOriginalPositionSnap`, same radius and hysteresis as clip edges, snap line shown), so a straight vertical move stays easy (`tests/unit/useClipDragGestures.test.tsx`). Reversed, trimmed clip thumbnails use the visible source interval in both software and worker rendering paths.

Holding or releasing Shift during an edge trim changes only snapping. Selected clips and linked audio/video retain the same trim scope in the live preview and committed edit.

Section resize observations update only the element that changed, so an audio or video child resize does not re-sample a transient parent split height during track-property edits.

Linked clip selections use a shared outline that follows the outer contour of the selected clip surfaces, including staggered edges and gaps. Individual selections retain their normal clip outline. Video and audio sections draw their respective portions independently.

## Performance features

- RAM preview caches 30 fps frames. It is built, but switched off (`RAM_PREVIEW_FEATURE_ENABLED = false` in `timelineHostConstants.ts`).
- Composition video bake regions render a compressed preview proxy through the export pipeline and use it as a single layer during editor preview playback. Clip-scoped video bake regions use the transient RAM preview path.
- Video bake proxy artifacts are runtime-only; project persistence keeps the region marks and resets volatile bake status after reload or timeline cache invalidation.
- Unbaking or removing a composition region while it bakes stops the bake render at once; it no longer keeps rendering in the background and holding the tab's export slot.
- Proxy caching keeps proxy frame ranges warm in the background.
- Clips whose source must be reloaded keep their normal body rendering and add
  the shared missing-media tint and border, so the reload state remains visible
  in both the main-thread canvas and projected timeline data.
- Export progress is shown directly on the timeline.
- Slot-grid view is animated through the same `slotGridProgress` state that drives the timeline/grid transition.
- When `useWarmSlotDecks` is enabled, slot-grid tiles can show deck warmup badges (`C`, `Wi`, `Wa`, `H`, `F`, `D`) that reflect reusable background playback state.
