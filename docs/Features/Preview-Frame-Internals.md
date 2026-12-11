[Back to Preview](./Preview.md)

# Exact frames: inside

For developers and agents. How the preview keeps scrub frames, shows the exact frame when paused, and runs content on its own clock. User docs: [Preview](./Preview.md), [Play, scrub and step](./Preview-Playback.md), [Move layers in the picture](./Preview-Edit.md), [Overlays, rulers and guides](./Preview-Overlays.md) and [More previews and screens](./Preview-Screens.md). The rest: [Preview internals](./Preview-Internals.md).

## Timeline scrub RAM cache

**Edit → Settings... → General → Performance — Timeline RAM cache** controls an additional
CPU pixel cache in 0.25 GB steps (binary GB/GiB), including 0 to disable it.
The default is up to 0.5 GB. The maximum is a quarter of browser-reported RAM,
capped at 4 GB; browsers without a memory estimate use a 1 GB maximum. The RAM
estimate is rounded/capped by the browser and is not a reading of free memory.
This is a per-editor-tab budget, not a reservation or a total application limit.

Non-proxy HTML-video scrub frames use a 960-pixel longest-side cap. A bounded CPU
pixel LRU retains frames beyond the separate 192 MB/192-frame GPU cache and uploads
them again on demand. The yellow ruler ranges include both tiers. Lowering the
budget immediately drops older CPU frames; settings persist across reloads.
Paused background loading progressively fills a budget-sized neighborhood, sharing
the allowance between active sources; its 72-frame queue is a batch size rather
than a total preload limit. Starting playback releases detached preload decoders
while retaining cached frames. During HTML-video playback, already decoded frames
also populate the cache opportunistically, with one bitmap conversion in flight
and no extra decoder. Seeking, busy conversions and a disabled RAM tier skip this
playback capture to prioritize playback.
Proxy caches, temporal effects and rendered RAM previews keep their own budgets (RAM preview is built, but switched off: `RAM_PREVIEW_FEATURE_ENABLED = false`).

Allocations evict older entries first. Catchable CPU capture failures lower the
effective RAM budget for the current cache owner; Settings reports the reduction.
GPU error scopes prevent failed uploads from becoming visible cache entries and
reduce the GPU budget on out-of-memory errors. Device loss clears both tiers.

A neighbour that lives only in the RAM tier starts its GPU upload without ending
the nearest-frame search, so a resident frame a few steps further still answers
the current render. HTML-video hold paths (`emergency-hold`, `same-clip-hold`,
`playback-stall-hold`) likewise prefer the cached frame nearest the target over
the last live capture. Without this, fast 4K scrubbing or a playback stall could
flash back to a frame up to a second old.
These safeguards do not guarantee recovery from a browser/process-level memory
termination. Capturing CPU pixels adds readback work, and restoring them adds a
GPU upload; the setting does not pre-decode an entire timeline.

## Frame-exact paused preview

Paused preview frames come from the HTML video element of the clip (or its caches) and are
judged by frame index, never by a time distance that also admits a neighbour:

- **Seeks go into the target frame.** Chromium truncates a seek position to whole microseconds
  but rounds demuxed frame timestamps (MP4: microseconds, WebM: milliseconds), so a seek to exactly
  k/fps presented frame k-1 for every third frame at 30 fps. Every HTML seek therefore goes to
  `htmlVideoFrameSeekTime`: up to 1 ms into the target's source frame, never past the middle of what
  remains of it (`src/services/layerBuilder/videoSyncFrameSelection.ts`, applied by
  `VideoSyncManager.safeSeekTime`). The position also stays at least 1 ms before the next frame:
  the demuxer rounds a seek to the container time base (±33 µs for MP4 at 1/15360 s) and starts
  at a keyframe it rounds onto, so a reversed clip's target, which sits 10 µs before a frame
  boundary, used to present the following keyframe and leave the paused preview empty on the
  last frame of every GOP. The background scrub-cache fill seeks each 1/30 s slot the same
  way (`SLOT_SEEK_LEAD_SECONDS`), so a slot no longer holds the frame before its own.
- **The previous frame is never the target frame.** A presented frame (its
  `requestVideoFrameCallback` timestamp) matches the target by its source frame bin; the
  "earlier PTS within one frame" allowance for averaged VFR rates keeps a 1 ms rounding margin, so
  floating-point noise (0.1333 − 0.1 < 1/30) no longer passes frame 3 off as frame 4. Only an
  element at the frame-exact seek position for the target counts as seeked onto it.
- **Jittered phone timestamps keep their frame.** Phone recorders stamp capture times: Android
  footage at 30 fps carries frames up to 4 ms off k/30. A presented timestamp up to a quarter frame
  before k/fps is labelled k/fps (`nominalPresentedFrameTime` in `src/services/videoSourceFrameRate.ts`,
  applied where `requestVideoFrameCallback` times enter the sync: seek callbacks, the Android frame
  capture and the decoder warmup), so the scrub-cache slot, the held-frame guard and the presented
  frame all name frame k. A timestamp within a quarter frame after the previous grid point is the
  previous frame, however late it was stamped, and never settles the next target. Before, on the
  Pixel 10 Pro, frame 246 (stamped 2.6 ms early) filled slot 245 and timeline frame 245 kept showing
  it, and frame 152 (2.8 ms late) settled a step to frame 153, so the paused preview stayed one
  keyboard step behind.
- **A late warmup report waits for the next frame.** The decoder warmup plays the element briefly
  and labels its capture with the frame the `requestVideoFrameCallback` reports. A callback that runs
  while `currentTime` is already more than half a frame past that frame's timestamp is late: the
  element may already show the next frame (`presentedFrameCallbackIsLate` in
  `src/services/videoSourceFrameRate.ts`). The warmup then waits for the next callback (up to three,
  and logs a warning if all three are late; `requestOnTimePresentedFrame` in
  `src/services/layerBuilder/videoSyncPresentedFrame.ts`) instead of labelling the picture as the earlier frame and
  pausing on it. Before, a callback that reported frame 0 at `currentTime` 0.0269 s cached frame 1
  as frame 0, and the paused preview showed frame 1 at timeline frame 0 until the next play (phone
  journey m1-edit 5, about one run in eight).
- **Held and cached frames show the target frame only.** The paused guard
  (`htmlVideoPausedFrameGuard.ts`) compares frame indices on the source grid, never finer than the
  scrub cache's 1/30 s slots; it used to accept anything from one 1/30 s slot back to 50 ms ahead.
- **Pause keeps the playhead.** After playback the playhead stays where the pause put it, and the
  frozen video element is seeked frame-exactly to the playhead's frame (`vf_stop_resync`): a paused
  element's clock does not prove its picture, the frame shown after playback can be one off the
  frame holding `currentTime` in either direction. Only an element already at the frame-exact seek
  position is kept as is. The playhead is no longer moved onto the video's frame a render later.
- **Failures are visible.** A frame-exact seek whose presented timestamp still is not the target's
  frame records `vf_seek_wrong_frame` (target, seek position, presented time) in the VF pipeline.
- **A jump keeps the last picture until the target frame arrives.** Paused, a jump inside the same
  video clips (playhead moved by a tool, `setPlayheadPosition`, a keyboard jump) used to show black
  for up to a second while the decoder searched the target frame: the paused guard drops every
  other frame, and the empty-frame hold covered only jumps under 250 ms. Now
  `PreviewCompositeHold` keeps the previous picture for any jump distance (`paused-seek-hold` in the
  preview frame counts) until the target frame is drawn. A different clip is never a stand-in, also
  not one of the same media: a jump onto another clip can still be black until it has its frame.
  Playback and export never take this hold. After 4 s without the target frame the preview warns
  once (`Paused seek: the decoder has not delivered the target frame`) and keeps the old picture.
- **Frame tools wait until every video layer shows the asked moment.**
  `waitForPreviewFrameReady(time, { timeoutMs })` (`src/services/render/frameReadiness.ts`) reads
  the render snapshot: a video clip at that time counts as ready only when the last frame was drawn
  for this timeline time and its layer shows the target's source frame (same frame-grid test as
  the paused guard), not through a hold path. It never throws and does not wait on animation
  frames: a hidden tab answers at once with `reason: 'tab hidden'`. Otherwise it answers
  `{ ready, missingLayers: [{ clipId, reason }], waitedMs, reason? }` with the reasons `not-drawn`,
  `held-frame`, `other-time` and `no-time`, and `reason: 'decoder timeout'` once the paused-seek
  hold has passed 4 s. `captureFrame` waits up to 3 s and returns the answer as `frameReady`, with a
  `warning` when a layer is still missing. `getFramesAtTimes` waits the same way after every seek
  and returns `frameReady[]` per frame plus a `warning` naming the frames that were not ready.
  A ready answer carries `basis`: `presented-frame` when the decoder reported every video layer's
  frame, `element-time` when one rests only on the element's `currentTime`.
- **A paused copy is only the target frame once the decoder presented it.** After a paused seek,
  `currentTime` names the target at once and `seeked` can come before the decoder delivers the
  frame (a 4K H.264 jump: seconds). Copies taken in between held the previous picture (black on
  Windows) and went into the scrub cache as the target frame; frame tools then reported ready while
  the old picture or black was on screen. `src/engine/texture/presentedVideoFrames.ts` follows each
  preview element's `requestVideoFrameCallback`: the scrub caches (`cacheFrameAtTime`,
  `captureVideoFrame*`) refuse a copy of a paused element whose presented frame is another one, and
  the paused collector does not treat such an element as standing, so the paused-seek hold keeps
  the previous picture. Playing elements, running exports, untracked elements and browsers without
  frame callbacks keep the old rule; an element that reports no frame 3 s after `seeked` drops the
  proof with a warning (`A paused video reported no presented frame after its seek`).
  Measured on Linux, `readyState` stays 1 while such a seek runs, so the preview cannot show the
  target before `seeked`, even when the frame callback already reported it.

`tests/playwright/foundation/preview-truth.spec.ts` checks this against the preview's real pixels
(frame-code clip, Next frame ×37, play/pause); `tests/unit/pausedFrameExactSeek.test.ts` pins the
seek positions, frame identity, guard and stepping at 24 to 60 fps, and the jittered timestamps of
the generated Android phone recording.

## Free Run

Free run lets content keep moving on its own clock, independent of the playhead and also while
the timeline is paused (a noise or signal effect that must always live, while MIDI or the
timeline only drive cues).

| Element | Switch | What runs free |
| --- | --- | --- |
| Imported video clip | Transform tab, Lock/Free | The HTML video source loops on its own clock instead of seeking with the timeline. |
| Composition clip | Transform tab, Lock/Free | Everything inside the composition: keyframes, effect time (`timelineTimeSeconds` of compute effects such as Analog Signal Lab), videos and nested compositions. |
| Video track group | Repeat button in the group header, or **Free Run** in the group context menu | Every clip on the group's tracks, see [Track Groups](./Track-Groups.md#free-run). |

- **Clock.** A free-run composition loops over the clip's In/Out range in composition time,
  forward at 1x on the composition's frame grid (clip speed and reverse do not apply to the
  clock). A clock starts when its element enters the picture and restarts after it left it (out
  of range, hidden track, solo elsewhere). The clip's own transform, keyframes, effects and masks
  stay on the parent timeline. A free-run composition nested inside another composition runs its
  own clock as well.
- **Render cadence.** While a free-run element is visible, the render loop keeps ticking during
  pause, but a frame is rendered only when a running clock reaches its next frame (composition
  frame rate, at most 60 fps); requested frames (edits, decoded video) render as usual. Without a
  visible free-run element nothing renders continuously. Running compositions preview at the
  playback scale (`NestedCompositionData.realtimePreview`), so free run while paused costs what
  playback costs. Measured headless on a 3840x2160 composition with nine Analog Signal Lab
  layers (December 2026): 20 GPU frames/s paused with free run against 20 during playback,
  main-thread render time 2.2 ms per frame in both, no long animation frames.
- **Export stays deterministic.** Export uses its own layer builder on timeline time and ignores
  free run, for video clips, composition clips and groups alike: a free-run element exports as if
  it were locked to the timeline. The RAM preview cache and the active-composition frame cache are
  bypassed while a free-run element is in the picture.
- **Persistence and undo.** `TimelineClip.freeRun` and `TimelineTrackGroup.freeRun` are saved with
  the project (`content` fields owned by `timeline` in the repository field classification,
  `ProjectClipFields`/`ProjectTrackGroupFields`, nested schema `ntg1`) and every switch is one undo
  step. Code: `src/services/freeRun/` (clock, targets) and
  `src/services/layerBuilder/freeRunLayerTiming.ts`.
