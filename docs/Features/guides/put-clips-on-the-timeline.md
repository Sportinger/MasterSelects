# Put clips on the timeline

Bring shots, pictures and sound onto the timeline, onto new tracks, at the size you want.

Try it interactively: **Info → Tutorials → Workspace Tour**, its third part, Timeline Basics.

## 1. Drag a clip onto a track

<figure class="docs-shot docs-clip">
<video src="../assets/timeline/clips/drop-media-on-track.mp4" poster="../assets/timeline/clips/drop-media-on-track.webp" width="1280" height="696" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags opera_house_dolly.mp4 from the Media panel onto Video 1; a ghost clip with its name follows the pointer, and after the drop the clip lies on Video 1"></video>
<figcaption>1 — Ghost clip: where the clip will land.</figcaption>
</figure>

Drag a video from the Media panel onto a video track. A **Ghost clip** shows where it will land. Let go: the picture lands on the video track, its **Linked sound** on a free audio track. If there is no free one, a new audio track is made.

Pictures and videos go on video tracks, sound on audio tracks. A track that does not take the file shows no ghost.

## 2. Choose the size

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The small Source sizing dialog after dropping a 1920 × 1080 video into a 1280 × 720 composition: Import 1920 × 1080 into Timeline 1280 × 720, with the buttons Fit, Stretch and Keep](../assets/timeline/source-sizing.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 259" aria-hidden="true" focusable="false">
<defs><marker id="source-sizing-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M117 236 L117 152" marker-end="url(#source-sizing-arrow)" />
<circle class="docs-shot-number" cx="117" cy="236" r="18" /><text x="117" y="236" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M295 236 L295 152" marker-end="url(#source-sizing-arrow)" />
<circle class="docs-shot-number" cx="295" cy="236" r="18" /><text x="295" y="236" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M474 236 L474 152" marker-end="url(#source-sizing-arrow)" />
<circle class="docs-shot-number" cx="474" cy="236" r="18" /><text x="474" y="236" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Fit: the whole picture fits, without distortion. 2 — Stretch: fills the frame and distorts. 3 — Keep: the file's own size.</figcaption>
</figure>

If the clip and your composition have different sizes, a small window asks: "Import 3840 × 2160 into Timeline 1920 × 1080".

- **Fit** – the whole picture fits into the frame, without distortion. The usual choice.
- **Stretch** – fills the frame exactly; a picture with another shape gets distorted.
- **Keep** – the clip keeps its own pixel size: a 4K shot shows only its middle. The default, also with **Esc**.

You can change the size later in Properties.

## 3. Drop where there is room

<figure class="docs-shot docs-clip">
<video src="../assets/timeline/clips/drop-into-gap.mp4" poster="../assets/timeline/clips/drop-into-gap.webp" width="1280" height="696" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drops dancer_stage_motion.mp4 onto the middle of the clip on Video 1; the new clip jumps to the free place right after it"></video>
<figcaption>1 — Gap: a clip dropped onto another moves to the nearest free place.</figcaption>
</figure>

Drop the next shot to the right of the first one. Dropped onto a clip, it moves to the nearest free **Gap** on the same track; nothing is covered. Do not hold **Shift** while you drop: that swaps the clip under the pointer for the new one.

## 4. Make a new track while you drop

<!-- picture pending: kind=doc-clip-operation; shows=the pointer drags a picture up to the top edge of the timeline, the strip "+ Drop to create new Video Track" appears, the clip lands on a new track; callouts=1 + Drop to create new Video Track, 2 + Drop to create new Audio Track; state=timeline with Video 1 and Audio 1; caption=1 — + Drop to create new Video Track: drag up to the top edge. 2 — + Drop to create new Audio Track: below the audio tracks. -->

Drag a picture up to the top edge of the timeline. **+ Drop to create new Video Track** appears: let go, and it lands on a new track above. For sound, **+ Drop to create new Audio Track** shows below the audio tracks. A title or a logo belongs on a track above the video, or the video covers it.

You can also right-click a track header and choose **+ Add Video Track** or **+ Add Audio Track**.

## 5. Drop several files from your computer

<!-- picture pending: kind=editor-shot; shows=three files from the computer dropped side by side on Video 1, the Media panel lists them too; callouts=1 side, 2 Media panel; state=after answering side in the browser prompt; caption=1 — side: the files follow one another. 2 — Media panel: the files are imported as well. -->

Drag files straight from your computer onto a track. With several files the browser asks: type **side** for one after another, **stack** to put them on top of each other at the same time: the first on the track you dropped on, each of the others on a new track. Files that do not fit the track, such as sound on a video track, are left out. They also land in the **Media panel**.

## I want to…

| I want to… | Do this |
|---|---|
| look at a clip before I use it | double-click it in the Media panel: it opens in the Source Monitor |
| put in only part of a shot | set In and Out in the Source Monitor, then use **Insert** or **Overwrite**: [Place](../Timeline-Tools.md#place-put-a-new-shot-in) |
| swap a shot and keep its place | hold **Shift** and drop the new one on the old clip |
| make a picture longer | drag its right edge: a picture starts 5 seconds long |
| drop a clip exactly where I let go, covering what is below | pick **Position / Overwrite Move** in the Place tools |

**Go deeper:** [Clip types](../Timeline-Clips.md) · [Tracks](../Timeline-Tracks.md) · [Timeline tools](../Timeline-Tools.md) · [Your first edit](./your-first-edit.md)
