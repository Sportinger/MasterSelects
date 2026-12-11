[Back to Timeline](./Timeline.md)

# Timeline edits: inside

For developers and agents. User docs: [Timeline tools](./Timeline-Tools.md), [Select, move and copy](./Timeline-Editing.md), [Clip types](./Timeline-Clips.md), [Edit sound](./Timeline-Audio-Regions.md), [Compositions](./Timeline-Compositions.md) and [Multicam](./Timeline-Multicam.md).

## Clip types

### Video / Image

- Imported from the media panel or by dropping files on the timeline.
- External drag previews are shown only for valid destinations. Video ghosts are always blue and audio ghosts are always green. A normal video-lane drop previews only the video, without an extra linked-audio ghost lane. Dropping a video that contains audio directly on an audio lane instead previews and places the linked audio on that exact lane plus the video on the lowest free video lane (normally `Video 1`); silent video, images, generated visuals, and other incompatible sources show no clip ghost on audio lanes.
- During video thumbnail generation, both the worker and software canvas keep decoded source previews visible while newer frames decode, then update them without blanking the thumbnail strip.
- **View > Thumbnails** immediately hides or restores timeline thumbnails, including cached frames and nested-composition segment previews. Clip titles, type pictograms, composition boundaries, and audio waveforms remain visible. Hidden thumbnails do not schedule timeline thumbnail warmups. The worker and main-thread software canvas both respect this setting.
- In Video Focus, holding Ctrl/Strg while dragging inside a visual clip marks a clip-scoped video bake region. Double-click marks the full visible clip. Clip-scoped regions currently use the transient preview cache path and can be unbaked or removed from the clip overlay.
- Holding Ctrl/Strg while dragging on the ruler marks a composition-scoped video bake region. Baking a ruler region renders the visible composition into a compressed WebCodecs proxy and substitutes that single proxy layer during preview playback, so the generic RAM cache indicator is not the durable bake source.

### Audio clips and regions

- Fades are authored through `audio-volume` keyframes.
- In Audio Focus with detailed or spectral display, holding Ctrl/Strg while dragging inside the waveform creates an inline audio region selection. Plain left-drag keeps the normal clip move behavior.
- Double-clicking a detailed audio clip in Audio Focus highlights the full visible clip as an editable audio region.
- Regions are marked by the track row (`useTimelineTrackRegionMarking.ts`), which finds clips by geometry. No element on top of the clip is needed, so it does not depend on the canvas and works for mouse, pen and touch. `clipRegionMarking.ts` decides what a clip can mark in the current view. Clips that open on double-click (compositions, captions, MIDI, scores, storyboards) keep that. Region overlays take the pointer only on their controls; the rest of the clip stays free to drag. `TimelineTrackRegionMarking.test.tsx` marks every kind with pointer events.
- Dropping an image from the Media Panel on a clip with Spectral Audio adds a spectral image layer at that spot.
- Left-dragging an already selected audio region moves that highlighted region along the clip without changing its duration; left-dragging outside the selected region keeps moving the whole clip.
- Dragging the selected audio region's left or right edge resizes the highlighted region.
- Matching audio edit operations move/resize in place with the highlighted region instead of being duplicated.
- The selected region exposes a horizontal gain line for direct level edits and side handles for fading that gain change in and out.
- Existing audio-region edit markers are displayed from the top of the clip downward when ranges overlap, and `Audio Region Markers` in the View menu hides/shows those markers without changing edit processing.
- Right-clicking the selected region opens direct Split/Cut/Copy/Paste actions first, then secondary non-destructive audio edit-stack operations in compact submenus such as silence, insert silence, delete silence, reverse, invert polarity, channel swap, mono sum, and Region FX presets. Split isolates the selected region as its own middle clip and selects that new clip. Cut removes the selected region from the track and leaves the original audio as left/right clip parts.
- Region FX presets are stored as region edit-stack operations, not ordinary whole-clip effects, so they stay attached to the selected source range when that region is moved or resized. Their exact waveform cache renders in the background while live playback routes the effect only when the playhead is inside the region.
- Simple detailed-waveform updates for those non-destructive region edits derive from the source waveform pyramid when possible, and region gain/silence preview is applied directly to the visible waveform columns while dragging. The lane keeps high-resolution detail without waiting for a full processed-audio render, and derivable processed-waveform refreshes run as background cache updates without showing the red waveform-generation border or progress bar. Scrub and playback preview also follow simple region gain/silence changes instead of always using the raw source level.
- Audio edit-stack chips appear on edited audio clips for quick state, while the selected clip Properties panel exposes an `Audio Edits` tab for inspection, bypass, removal, clear, bake, unbake, and bake history.
- Below a clip height of 56 px (`COMPACT_CLIP_HEIGHT_PX` in `utils/timelineNarrowClip.ts`) the in-clip edit bar (`ClipAudioEditStackControls`) folds into its count button so it does not cover the clip; the full bar unfolds on click and folds again when the mouse leaves or on Esc.
- Below the same height the clip edge wins over everything else on it: fade handles start where the trim edge ends (with a finger 10 px further in, past the wider touch target `TRIM_TOUCH_SLOP_PX`), keyframe ticks on the edge stay visible but let the pointer through (`yields-to-edge`), and the video/audio split divider takes only a thin band over the clips (its full grab area stays over the track headers). The fade handle has its own ramp cursor, so it no longer looks like a trim edge. Fades stay reachable in the clip menu and the inspector.
- A finger has no hover, so the edge handles may not be mounted when it lands. The row's touch pointerdown (`useTimelineTrackClipTouchRowEvent`) therefore decides itself with `trimEdgeAtClipOffset`: within half the handle plus `TRIM_TOUCH_SLOP_PX` of an edge it calls `onTrimStart`, otherwise it moves; a pen gets no slop, locked tracks never trim. The reach into the clip is capped at a third of its width (`trimEdgeInwardReachPx`), so the middle third of a short clip always moves; the shell handles cap their finger slop the same way (`--trim-touch-inner`), and so do the 44 px handles of the phone timeline (`PhoneTrimHandles`). On coarse pointers the selected clip of a track keeps its shell mounted without hover.
- Chrome's touch adjustment moves a finger's pointerdown onto a nearby element it considers tappable (one with `:hover` styles), so on a 40 px track a finger in the middle of a clip landed on the track divider or the fade handle. The clip row has a coarse-pointer `:hover` rule (`TimelineTracksLanes.css`) so it is a candidate itself, and the row and the shell trim and fade handles judge by the element really under the touch point (`utils/timelineTouchTarget.ts`). A finger really on a fade handle drags the fade by pointer events (`useClipFade`). Test: `useTimelineTrackClipTouchRowEvent.test.tsx`.
- Bake renders active region edits into a new WAV media source in the Media Panel `Baked Audio` folder, stores the project-local file under `Raw/Baked Audio/`, and resets the clip edit stack. Unbake restores the latest reversible bake to the original source media and the pre-bake region edit stack when that source media is still present in the project.
- **Waveform pyramid resolution:** the displayed waveform comes from a pyramid that is content-addressed by the **source** (one pyramid per media file, shared by all its clips). The reference is stored per clip (`audioState.sourceAnalysisRefs.waveformPyramidId`) and is only back-filled onto the clip that triggered analysis (`clipWaveformAnalysisActions.ts`). A clip created/rebuilt before the source finished analysing can therefore end up with an empty ref and fall back to a **single-channel (mono)** render while its siblings render full stereo. `TimelineClipCanvas` guards against this by back-filling a missing ref at render time from the media file or any sibling clip of the same source (`enrichClipsWithSourceWaveformRef`). Per-clip refs are a cache, not the source of truth — never assume a clip without one has no waveform.

### Text

- Created through the timeline text slice.

### Extending layers without a source end

- Drag either timeline edge to extend text, still images, solids, motion layers, cameras, lights, MIDI, storyboards, generated scenes, Gaussian avatars, splat effectors, or static models and Gaussian splats beyond their initial duration.
- A MIDI clip is a window onto its notes: trimming hides notes, it does not delete them. Splitting a MIDI clip (`partitionMidiNotesAtCut`) gives each part its whole notes and keeps the hidden ones too, before the left part's window or after the right part's, so enlarging a part brings them back. Glue (`mergeMidiNotes`) keeps a hidden note only where it stays hidden, before or after the merged clip; one that would land inside it is dropped instead of turning audible, and stacked copies keep each hidden note once. Notes hidden before a clip that starts at 0 s come back after you move the clip right and enlarge it to the left, as with an uncut clip.
- The extended duration stays in place after release and subsequent edits, aligned to the composition frame grid. The initial duration is only a starting length for these sources.
- Lottie and Rive clips can extend when looping is enabled. Recorded video/audio, non-looping vector animations, and model or splat frame sequences retain their source-duration limits.

### Vector Animation

- Lottie is imported from `.lottie` packages or Lottie JSON files from the Media Panel.
- Rive is imported from `.riv` files and rendered through the Rive WASM canvas runtime.
- Both providers use the same canvas-backed render path as text and solids, so preview, nested comps, and export stay aligned.
- Exposes per-clip loop, end behavior, playback mode, fit, render resolution, animation selection, and background controls in the Properties panel.
- State machines can be selected in the provider tab, with state changes stored as blue stepped keyframes when state names are available.
- Boolean and numeric state-machine inputs appear as normal stopwatch-keyframed properties.
- Rive Data Binding exposes view models, instances, static string/enum values, and keyframed numeric/boolean/color values.
- When loop is enabled, the clip can be extended beyond its source duration on the right trim edge without freezing on the first pass.

### Solid

- **Blank Clip** in the add menu creates a fully transparent, composition-sized solid named Blank: a canvas for generator effects such as Stick Figure.

#### Solid size

- A solid is as large as its composition unless it has an own **Size** (`solidSize`, whole pixels 1–16384). Then its picture has exactly that many pixels, and effects on it (noise, scanlines, analog looks) work on those pixels, whatever size it is shown at. Example: a PAL 768×576 solid keeps PAL noise grain when it is scaled onto a small TV in a 3840×2160 composition.
- Effects on a sized solid also render at its size (half of it at Half preview resolution), then the result is scaled into place. A 768×576 solid in a 3840×2160 composition has 1/19 of the pixels, so pixel-by-pixel effects cost about that share; Analog Signal Lab, whose PAL stages always use the same raster, costs about 1/7. A composition-sized solid cut down to a small screen by a mask still pays for the whole frame.
- Set it in Properties (Size: Composition, PAL 768×576, PAL 720×576, NTSC 640×480, HD 1920×1080, Custom with W/H fields) or with the AI tools: `createSolidClip` takes `width` + `height`; `updateSolidClip` takes `clipId` and any of `color`, `width` + `height`, or `compositionSize: true` (back to the composition size). Size changes are one undo step each. `updateSolidClip` is available to the Fast, Medium and Slow chat but not to agents on the pinned kernel catalog (`KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES`). For the same reason the tool definition of `createSolidClip` does not list its size arguments.
- Solids without a size, including every solid in older projects, stay composition-sized and follow composition size changes. A solid with a size keeps it when the composition changes, and keeps it through save/load, copy/paste, nesting and undo.

#### Placing a sized solid in a larger composition

- **Scale 1 = one solid pixel per composition pixel.** A 768×576 solid at scale 100% covers exactly 768×576 pixels of a 3840×2160 composition (20% of its width, 26.7% of its height), centred. The size of a layer at scale `s` is `w·s × h·s` composition pixels.
- **Position** (Properties and AI `setTransform` x/y) is in composition pixels from the composition centre: x positive to the right, y positive **down**. Stored internally as a fraction of the half composition size (`position.x = x / (W/2)`). With the default anchor (0) the solid's centre sits at that point.
- **Covering a rectangle** of `rw × rh` pixels whose centre is at `(cx, cy)` (measured from the composition's top-left corner, as in an image editor), with a `w × h` solid in a `W × H` composition:
  - position `x = cx − W/2`, `y = cy − H/2`
  - uniform scale to cover `s = max(rw / w, rh / h)` (fit inside: `min`), or exact per axis `scaleX = rw / w`, `scaleY = rh / h`
  - Example: TV screen 589×442 centred at (1200, 800) in 3840×2160, PAL solid 768×576: position (−720, −280), scale 76.74% (= 442/576; covers 589.3×442), or Scale X 76.69% / Scale Y 76.74%.
  - If the pixel count does not matter, a Custom size of 589×442 at scale 100% gives the same rectangle.
- **Masks are in layer space:** mask points are 0–1 across the solid's own picture (`x = px / w`, `y = py / h` for solid pixel `(px, py)`), and the mask moves, scales and rotates with the layer. The mask texture itself is rasterised at the composition size and stretched over the layer.

### Motion Shape

- Rectangle, ellipse, polygon, star and path shape clips are timeline clips with JSON motion definitions.
- Right-click empty space on a video track → **Add Layer** adds Rectangle, Ellipse, Polygon or Star clips; the Media panel add menu creates them too.
- Solid clip context menus expose Convert Solid to Motion Shape.
- The Motion tab exposes primitive, size, radius, fill, and stroke controls.
- Motion shape replicator controls can enable a grid, edit X/Y counts, edit X/Y spacing, and keyframe the per-instance fade.
- Solid clips can be converted in the store to motion rectangle clips while preserving timeline identity, timing, transform, effects, and keyframes.
- Motion shape rendering uses WebGPU SDF textures, then the normal compositor stack.

### Mesh

- Primitive 3D meshes such as cube, sphere, plane, cylinder, torus, and cone.
- Rendered as 3D clips with full transform and keyframe support.

### Composition

### Camera and Splat Effector

- Camera clips and splat-effector clips are first-class clip types in the store and copy/paste flow.
- Camera clips use a compact `3D` plus video-camera badge in both DOM and canvas timeline rendering.
- Camera/native-gaussian clips expose camera-oriented property labels in the keyframe UI.
- New and reset camera clips start at Z = 1 so their eye is outside the scene origin.

### YouTube Download

- Pending download clips are represented in the timeline while the download is in progress.

## Clip operations

Timeline snapping starts disabled unless a previous choice was saved. Hold `Shift` to snap temporarily; `Alt` bypasses snapping. The magnet button saves your on/off preference.

| Action | Current Behavior |
|--------|------------------|
| Move | Drag a clip or a multi-selection with a mouse, or hold briefly and drag with touch. |
| Trim | Drag clip edges with a mouse or touch. Coarse pointers receive enlarged edge hit targets. |
| Cut tool | `C` selects the Blade tool through the timeline tool palette; click clips to split them. |
| Split at playhead | `Shift+C` in MasterSelects, preset-specific alternatives elsewhere. |
| Split All Tracks at Playhead | Available in the Cut flyout; runs through the shared timeline edit operation kernel. |
| Blade all tracks | Available in the Cut flyout as a mode; splits every unlocked visible clip crossing the click time. |
| Trim start/end to playhead | Available in the Cut flyout; trims selected clips through the operation kernel and keeps linked audio aligned. |
| Ripple delete | Available in the Cut flyout and clip context menu; deletes selected clips and closes the affected track gap through the operation kernel. |
| Delete Gap | **Delete Gap** in the Cut flyout, **Delete Gap at Clip Start** in the clip context menu, and **Erase Space Between Clips** when you right-click the empty space itself; closes that one gap through the operation kernel. |
| Erase Space Between All Clips in This Layer | Right-click empty timeline space; closes the gaps on the clicked layer from the clicked point onward as one undoable operation. |
| Erase Space Between All Clips | Right-click empty timeline space; closes all gaps on unlocked visible tracks as one undoable operation. |
| Fit comp to window | Available from the zoom controls and empty timeline right-click menu. |
| Add Layer | Right-click empty space on a track → **Add Layer** starts the new clip at the beginning of that empty space: right after the previous clip on the track, or at 0 on an empty track. |
| Right-drag empty space or clips | Scrubs the playhead without opening the timeline context menu; context menus open only for a single right-click. |
| Edge playhead drag | Left-drag or touch-drag the ruler or playhead head against either visible lane edge to auto-scroll proportionally; persistent snapping plus the `Shift` temporary-enable and `Alt` bypass modifiers remain active. Snapping to a clip end lands on its last visible composition frame instead of the exclusive time immediately after it. |
| Sync via Audio | Clip context menu action for selections with at least two audible clips; aligns selected audio/video pairs by waveform correlation and writes one manual linked group. |
| Lift range | Available in the Cut flyout after drawing a Range Selection; removes the range and leaves a gap. |
| Extract range | Available in the Cut flyout after drawing a Range Selection; removes the range and ripples following clips left. |
| Copy | `Ctrl+C` copies selected keyframes first, otherwise selected clips. Clip right-click exposes the same clip-copy command. |
| Paste | `Ctrl+V` pastes keyframes if the clipboard has them, otherwise pastes clips. Empty-space right-click exposes Paste at the clicked time and layer. |
| Delete | `Delete` / `Backspace` removes selected keyframes first, then clips. |
| Reverse | Available from the clip context menu and via clip state. |
| Freeze | Properties › Speed Change › Freeze, or clip context menu › Freeze frame at playhead. Holds the currently resolved source frame; linked audio is silent. |
| Create Subcomposition | Clip context menu action that moves the selected timeline clips into a new composition and inserts that composition back into the current timeline. |
| Blend mode | `+` / `-` cycles blend modes on selected clips. |

- Linked clip partners use the same live drag geometry as the directly dragged clip, so linked audio/video and manual linked-group peers stay visually in sync while moving.
- Dragging a multi-selection across video or audio tracks moves every selected clip in that track family by the same track-index delta, preserving relative layer spacing in the live preview and committed edit. Cross-family partners such as linked audio stay on their corresponding audio tracks.
- Two-finger pinch zooms the timeline around the moving gesture midpoint and preserves the time under that midpoint while the fingers move.
- A stationary touch opens the same context menu as a right-click; movement, a second touch, or pointer cancellation aborts the long-press gesture.
- Audio drops never commit an overlap on the target audio layer: placement advances to a free interval and can open a new compatible layer when the existing layers cannot accept the clip.
- Creating a composition from an existing composition wraps it as a nested composition while inheriting the source composition's resolution, frame rate, and duration.

### Copy and Paste

- Copying clips includes linked audio automatically when the video clip is selected.
- Right-clicking a clip provides Copy; right-clicking empty timeline space provides Paste when the timeline clipboard contains clips.
- Copy/paste preserves vector animation clip type and vector animation settings.
- Copy/paste preserves motion shape definitions.
- Copy/paste preserves composition clips as visual nested-composition sources; linked composition-audio wrappers remain audio-only and are never prepared as visual waveform layers.
- Copying keyframes stores them relative to the earliest copied keyframe.
- Pasting keyframes targets the selected clip when exactly one clip is selected; otherwise it falls back to the original clip from the clipboard data.
- When timeline clips or keyframes are selected, timeline clipboard shortcuts take precedence over Media Panel clipboard shortcuts.

### Timeline Tool Palette

- The ruler/header strip contains a compact grouped timeline tool palette.
- UX: the palette is always visible, with every tool button in place at full size like a normal toolbar (issue #256). The hold-to-open grouped-tool flyout is available.
- Root groups are Selection, Cut, Trim, Placement, and Navigation/Marking.
- Clicking a root button activates the last enabled child tool for that group.
- UX press-drag-release (issue #256): the whole root button is one target — there is no chevron/edge hit-zone. A short click just activates the group's current tool. Pressing and holding past `HOLD_TO_OPEN_MS` (200ms, pointer still down) opens the unclipped portal flyout; the pointer is captured so the user can slide off the small button onto the items and release over the desired tool to select it in one continuous gesture. Releasing back on the root button activates the current tool (a hold-and-release without choosing never swallows the click); releasing over empty space cancels. Right-click and the keyboard (`ArrowDown`) open a sticky, click-to-pick flyout instead (no held pointer to drag with).
- Enabled tools are Select, Track Select Forward/Backward/Forward All Tracks, Range Selection, Blade, Blade All Tracks, Glue, Split at Playhead, Split All Tracks at Playhead, Trim Start/End to Playhead, Ripple Trim Start/End to Playhead, Ripple Delete, Delete Gap, Edge Trim, Ripple Trim, Rolling Edit, Slip, Slide, Rate Stretch, Position/Overwrite, Hand/Pan, Zoom, Marker, In Point, Out Point, Pen/Keyframe, and MIDI Pencil.
- Trimming one of several selected clips moves the same edge of the other selected clips only where it lines up with the grabbed edge (within half a frame); they follow live while dragging. To give a whole cut a longer start: select everything (Track Select Forward All Tracks or Ctrl+A), move it right if there is no room, then drag the start edge of the first clips left; only the clips that begin there grow, each as far as its source allows.
- Track Select Forward, Track Select Backward, and Track Select Forward All Tracks are enabled selection subtools; they select from the clicked time through the `select-clips-from-time` operation. A press anywhere on the row counts, also in a gap or on a clip's trim/fade handle at a cut (`useTimelineTrackSelectTool`, capture phase, so those handles do not start a trim while the tool is active). No key is assigned by default: **A** cycles through the selection tools (Shift+A backwards), and each tool can get its own key under **Edit → Settings... → Shortcuts**.
- Range Selection is an enabled selection mode. Dragging on timeline space stores a timeline range with the affected unlocked visible track IDs and leaves a persistent range overlay for later lift/extract/copy commands.
- Shared tool previews render through `TimelineToolOverlayLayer` for section-scrolled overlays such as Track Select highlights, Blade All Tracks cut lines, and blocked tool messages.
- Active pointer tools set a matching icon cursor so the selected tool remains visible at the mouse pointer. Blade, Range, track-selection, trim modes, Hand, Zoom, Marker, In/Out, and Pen/Keyframe expose custom SVG cursor glyphs with normal CSS fallbacks.
- Hand/Pan drags the timeline surface horizontally without moving clips. Zoom clicks around the pointer and uses `Alt` or `Shift` for zooming out.
- Tool selection is treated as non-mutating and remains available during export; mutating commands are blocked while export is active.

### Cut Tool

- Blade hover/click is handled by the timeline tool pointer dispatcher, which writes shared preview state and commits through `applyTimelineEditOperation`.
- Split-at-playhead, AI single-clip split, AI bulk split-at-times/evenly, AI move, AI trim, and AI reorder all route through `applyTimelineEditOperation`.
- Lift Range and Extract Range also route through `applyTimelineEditOperation`; they split clip boundaries at the selected range and clear the range overlay after commit.
- Mutating operation-kernel commits and global undo/redo are blocked while export is active.
- Timeline edit operations expose replay descriptors for Guided Action playback, so Blade, Track Select, Trim, Slip/Slide, Placement, Lift/Extract, and related operation-kernel edits can be represented as semantic timeline replay targets without DOM clicks as the execution source.

### Trim Tools

- Deleting a gap or all gaps moves the playhead with the remaining material, including during playback. Positions inside a removed gap land at its beginning; positions before it stay unchanged. Existing clip overlaps are preserved.
- For gap deletion on several tracks with different gaps, the playhead follows the selected clip's affected track, or the first affected track when none is selected. A single explicitly targeted track takes precedence. Linked audio/video gaps are counted once.
- Trim-to-playhead and ripple-trim-to-playhead commands run through the shared operation kernel and preserve linked audio/video timing.
- Edge Trim, Ripple Trim, Rolling Edit, and Rate Stretch reuse the existing trim handles, but commit through `applyTimelineEditOperation` instead of direct clip mutations.
- Edge-trimming a linked video/audio clip resizes the linked partner live in the canvas preview, including the source-extension ghost. The partner is trimmed along unless the grabbed clip is selected without it (`Shift`+click selects one clip without its partner; `shouldIncludeLinkedTrim` in `useClipTrim.ts`). `Alt` does not change the trim scope; during a trim it only turns snapping off.
- Clips on one track do not grow over each other. With the Select, Edge Trim and Rate Stretch tools, the left and the right edge stop at the next clip, with snapping on or off. When linked or selected clips are trimmed together, the first one that meets a neighbor stops them all. MIDI and score clips may overlap.
- Dragging a clip over its neighbor on the same track overwrites the covered part, including the neighbor's linked sound. The dragged clip's own sound stays on its track when that leaves enough room. Other sound, such as music, is never shortened: the dragged sound then goes to a free audio track or a new one. Moves on the phone and by AI tools place linked sound the same way.
- Every move and trim is checked before it is written. An edit that would put two clips on top of each other is refused: the editor shows "Not applied" with both clip names, AI tools get the reason as their error, and an AI batch retries a refused move once its neighbor has made room. Overlaps in older projects stay editable and can only get smaller. Edits from other people in a shared project arrive already merged and are not checked.
- New clips are added through `addNewClips` (`helpers/newClipPlacement.ts`): add-clip actions for media, solids, text, shapes, nulls, adjustment layers, cameras, lights, meshes, flocks, storyboard frames and live inputs; paste; and the phone's duplicate, which pastes right behind the block. A clip without room keeps its time and goes to the next free visible, unlocked track of its type (video upwards, audio from the top), or to a new track. Clips meant for one track move together; new clips that cover each other are split into lanes; pictures added together keep their stacking order. Stacking tracks (MIDI, score) are not checked. Sound recording passes `allowOverlap` and stays on its track. A paste, together with a track it had to create, is one history batch (`clipboard/clipboardPasteCommit.ts`), so one Ctrl+Z takes both back; in browser and folder projects that batch is one repository transaction. The media of pasted clips loads afterwards as a background revision, never as an Undo step of its own. Each reroute is logged under `ClipPlacement`. AI tools that create text, solids, shapes and nulls report the track they used and a `note` when it differs from the requested one. Creating an adjustment layer on an occupied track fails with `MD7_ADJUSTMENT_TRACK_OCCUPIED`.
- Edits that move existing clips without a user-chosen target use `rerouteClipsWithoutRoom` instead of a refusal: linked sound that follows its picture in moves, placements and gap deletion (`rerouteOccupiedLinkedAudio`), clips aligned by sync by sound or a linked group (the master stays), and a downloaded clip whose real duration runs into its neighbour.
- Ripple delete shifts each kept clip left only by the deleted time before it on its track, so a kept clip between two deleted ones is not overlapped by the next one. The result is checked like any other edit.
- Slip and Slide are available as registered operation-kernel modes. Dragging a clip body with either tool previews the slip/slide and commits through `applyTimelineEditOperation`; `Alt` slips independently from linked audio/video.
- Trim mode activation gives Blade, Hand, Zoom, and Range clicks priority over trim/fade handles.

### Placement Tools

- Position/Overwrite is an enabled Placement mode. Dropping media in this mode uses the shared `place-timeline-range` operation to clear the target range before the new clip is created.
- The placement operation supports insert-style space creation and overwrite-style range clearing, including split/trim/delete behavior and linked video/audio split preservation.
- Normal Select-mode drops still use gap-aware placement. Position/Overwrite intentionally keeps the requested drop time and lets the kernel trim/delete the affected target range.
- Insert, Overwrite, Replace, Fit to Fill, Append, Place on Top, and Ripple Overwrite are enabled when the Media Panel or Source Monitor exposes a current source item. The commands resolve the source, prepare the affected range through the placement operation, then create the new clip on the target track.
- Replace, Fit to Fill, and Ripple Overwrite prefer the selected timeline range or selected compatible target clip. Insert and Overwrite use the playhead. Append uses the end of the compatible target track, and Place on Top uses a free upper video track or creates one.
- New visual media clips keep the default 100% scale; users resize or fit them manually in the Properties panel when needed. `runTimelinePlacementCommand(mode, { visualScaleMode })` can place them fitted instead; the phone editor's source monitor passes `'fit'`, like its media import.
- Source Monitor In/Out marks constrain the placement source duration and source in point. Clearing the marks returns placement to the full source duration.
- Source Monitor exposes a full-width source timeline with ruler, playhead, draggable In/Out handles, audio-file playback, and direct Insert, Overwrite, Replace, Fit, Append, and Top buttons, so source edit commands are available outside the timeline tool flyout.
- Clicking a track header targets that video or audio track for source edits and clip paste. Clicking the same highlighted track again clears that target.
- Hovering or focusing Placement commands in the timeline flyout or Source Monitor publishes a non-mutating placement preview. The shared overlay renders ghost clips on affected tracks and shows the source In/Out bounds used for the command.

### Pen / Keyframe Tool

- Pen/Keyframe is an enabled Navigation/Marking mode with a dedicated cursor.
- Clicking a visible keyframe property lane adds or updates a keyframe at the clicked time.
- The inserted keyframe value is sampled from the existing property lane by linear interpolation, so adding in-between keys preserves the current visible curve value before further edits.

## Selection

- Click selects a clip. Clicking it again keeps it selected by default. Enable **Edit → Settings... → General → Timeline → Deselect selected clips on repeat click** to restore click-to-deselect; the preference persists in this browser.
- `Shift+Click` adds or removes only the clicked clip, without its linked partner; `Ctrl` has no selection role on clips.
- Normal click on a linked video clip selects both the video and linked audio clip.
- Marquee selection also activates linked audio partners for selected video clips.
- Refreshing the page restores the active composition, selected clips, and the focused clip in Properties for that browser tab. Clips absent from the saved project are ignored; an empty selection stays empty.
- Keyframe selection uses the same shift-toggle pattern.

### Keyframe Selection

- `Delete` removes selected keyframes before it removes clips.

## Compositions, multicam and parenting

### Nested Compositions

- Composition clips can be nested to a depth of 8.
- Composition changes propagate into nested render data immediately, including layer additions/removals and source-type conversions while the child timeline remains active.
- Pinned parent and child previews share nested frame timing in both navigation directions; parent playback drives the child preview through the visual composition wrapper rather than its linked audio companion.
- Selected clips can be converted into a new nested composition from the clip context menu.
- A composition marked as slot output (Media panel > `Use as Slot Output`) shows the live Slot Grid program instead of its own clips while a slot plays, wherever it is nested, for example on the screens of a 3D stage. See [Slot Grid: Slot Output](./Slot-Grid.md#slot-output).
- Composition switches trigger clip entrance/exit animations in the timeline UI.
- Vector animation clips inside nested comps render through the same canvas path used in the primary timeline and export flow.
- **Free Run** (Transform tab, Lock/Free, on the composition clip) runs the composition on its own clock: it loops over the clip's In/Out range, also while the timeline is paused, and everything inside (keyframes, effect time, videos, deeper compositions) follows that clock. The clip's own transform, keyframes and effects stay on the parent timeline; export stays on timeline time. Video track groups offer the same as a group switch. Details: [Preview: Free Run](./Preview-Frame-Internals.md#free-run), [Track Groups: Free run](./Track-Groups.md#free-run).

### Transitions

User guide with pictures: [Dissolve Transitions](./Transitions-Dissolve.md).
- Transitions operate between adjacent clips on the same track.
- The [Transitions panel](./UI-Panels-Internals.md#transitions-panel) offers 2D families (dissolve and dip, wipe and iris, push and slide, rotate, zoom, stylize, glitch, light, motion blur and pattern) and 3D variants such as flip, card spin, tumble, roll, cube, door and fold. A family card holds its variants; pick the variant, direction or color in the transition's Properties tab.
- Dragging a transition from the Transitions panel targets a clip junction. Hover preview shows the transition body, real source-handle coverage, and red hold-frame fallback coverage when the requested duration extends past available source material.
- The default placement is virtual `center`: the transition body is centered on the cut without moving either clip. Preview and export sample the incoming left handle before the clip start and the outgoing right handle after the clip end; when either side lacks real source material, the nearest first/last frame is held and shown as red fallback coverage.
- Existing transition bodies render on the timeline, can be selected, moved left/right by dragging the body, resized by dragging either edge, and expose duration plus handle/hold details in the transition-scoped Properties tab. Move snaps to the centered cut position and to available source-handle edges; resize snaps to the same source edges. Move and resize previews show the same source-handle and red hold-frame feedback. Transition durations are not capped by clip length; missing material is represented with hold-frame fallback.
- Preview and export share the same transition planner and layer assembly. Wipe transitions use compositor transition metadata rather than clip effects.
- Double-clicking a transition body opens its linked transition composition. Mapped-v3 has exactly one full-duration outgoing source clip and one incoming source clip; panels and generated layers may remain additional editable layers. Legacy segmented compositions prompt for an explicit upgrade and are otherwise opened unchanged. See [Transition Compositions](./Transition-Compositions.md) for mapped timing, template versions, parity, and the backup lifecycle.

### Multicam

- Sync via Audio is available for selected audio/video pairs. Hour-long recorder stems and large camera files are read streamed (see [Audio](./Audio-Processing-Internals.md#multicam-and-analysis)), and the AI chat can run the same sync and multicam build through `syncClipsViaAudio`, `getAudioSyncStatus` and `setMulticamMode`.
- Linked group movement preserves offsets so sync timing stays intact.
- Multicam cut mode (the **Multicam** toggle in the Multi Preview) treats every video track with plain camera clips (speed 1, not reversed) as one camera angle, top track = key 1. The first activation rebuilds the program: at every moment only the topmost camera with material keeps a clip, the other camera tracks are cut out, and all clips of the composition, including the synchronized audio, join one linked group. The camera sources are stored on the composition, so a cut-out range can be refilled from the original material later.
- With cut mode on, keys `1`-`4` switch cameras. During playback a key cuts at the playhead; the new camera runs until the next existing cut. While paused a key switches the whole segment under the playhead and keeps its boundaries. A camera fills only the part of the range where it has material, and pressing the key of the camera already on air does nothing. Every switch is one undo step.
- A switch follows the program where it is now: if the cut was moved after multicam was enabled (for example everything shifted right with Track Select Forward All Tracks), the piece on air at the playhead tells how far (in a gap the nearest piece, the one after the gap on a tie; a lead-in ending exactly at the cut does not count, since it comes from another moment), and the new camera cuts in material from the same moment (`withProgramSync`).

- A switch leaves no unnecessary cut: when the new piece continues the same camera shot on either side (same camera track and source file, seamless on the timeline and in the source, same transform, effects, masks, grade and grade version), the pieces join into one clip. Keyframes (for example a tracked mask) move onto the joined clip, shifted by its start; pieces on camera tracks without a group link (copied compositions) count as program pieces too. Each switch also joins any other such leftover cuts of the program (`mergeContinuousProgramPieces`).

- Dragging the edge of a program piece rolls the multicam cut: the piece of the other camera that meets it there takes the opposite edge along, so the program stays gapless and only the cut point moves (Premiere-style rolling edit across camera tracks). The roll stops where either side would drop below one frame or run out of material; the live preview shows both pieces, and one undo step reverts it (`multicamRollTrim.ts`). Pieces without a neighbor at that edge trim as before.
- Program pieces are ordinary clips that keep the camera clip's transform, effects, and masks, so trimming, grading, and export work unchanged. Turning the toggle off keeps the edit and gives the number keys back to their normal shortcuts; turning it on again continues on the same program without rebuilding it.

### Pick Whip Parenting

- Clips and tracks support parent-child relationships.
- Parent-child links are rendered as overlays with the pick-whip interaction.
- A child inherits the parent's position, rotation, and scale as one composed 2D
  transform. Uniform parent scale affects both the child's own scale and its
  offset from the parent, so linked animation stays identical across differing
  source aspect ratios.
- Parent rotation turns the child's offset rigidly in composition pixels and in
  the same direction the compositor draws `rotation.z` (counter-clockwise on
  screen for positive values), so a rotated parent spins its whole group like
  After Effects on any composition aspect. 2D positions are stored as
  normalized half extents, so the offset is converted to pixels with the owning
  composition's size, rotated, and converted back; effective-3D groups rotate in
  isotropic, Y-up scene units. `src/utils/parentPositionFrame.ts` owns this
  frame for preview, export, nested and transition compositions, the scene
  path, and the Structure planner. A parented 2D clip whose composition size is
  unknown falls back to a square frame and logs a warning.
- Set Parent and Clear Parent keep the child's world transform exactly, also
  with a rotated parent on a non-square composition: the inverse uses the same
  pixel frame, so a set/clear round trip restores the original values.
- Opacity remains local to each clip and is never inherited through the
  pick-whip relationship.
- During playback and scrubbing, an active parented video layer holds its last
  owner-matched frame while its decoder seeks, preventing a temporary black
  layer without filling genuine timeline gaps.
