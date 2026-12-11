# Track a surface and link clips

A surface track follows a flat area in a video, such as a wall, a poster or a floor. A text, picture or video clip linked to it moves with the area, either bent onto it or upright. First steps: [Surface Tracking](./Surface-Tracking.md).

<figure class="docs-shot docs-clip">
<video src="assets/tracking/clips/surface-corners-track.mp4" poster="assets/tracking/clips/surface-corners-track.webp" width="1280" height="678" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags the four tracking corners onto the edges of the stage opening in the opera house video and clicks Track →; the Preview runs through the first second of the shot while the camera moves forward and the corners stay on the stage opening."></video>
<figcaption>Set the four corners on the stage opening, then Track →.</figcaption>
</figure>

## Options

### Set up and track

**+ Surface** – starts a new surface track. Four corners appear in the Preview.

**Set area** – lets you drag the four corners. Put them around a flat area with some texture; the corners stay inside the picture. With the keyboard, **Tab** to a corner and move it with the arrow keys; **Shift** moves further.

**Exclude area** – four corners around something that passes in front of the surface for a while, such as a hand or a shoe. Click **Apply correction** to save it. From that frame on, the tracker ignores that part; end it under **Overlay** with **End occlusion here**.

**Apply correction** – saves the corners you changed for this frame as a fixed point. Do this before you move the playhead.

**Start** and **End** – the part to track, in seconds of the original video, between the clip's In and Out points. The playhead must lie inside.

**← Track** and **Track →** – track backwards or forwards from the playhead. **Cancel** stops and keeps the previous result. When the surface is lost, tracking stops and the message under the buttons says why.

The coverage bar shows where the track has a result; gaps have none. Under it, the editor counts the tracked frames and your fixed points.

The **Tracks** list holds every track of the video. Click one to select it, the bin icon deletes it. **Name** renames it.

### Use a track

**Project onto surface** – bends a clip onto the surface, like a poster stuck to the wall. It shrinks, turns and tilts with the area.

**Attach element** – lets a clip follow the surface but stay upright and facing you, like a label that floats next to it.

Both open a small chooser: type in **Find a clip…**, pick the clip under **Choose clip…** and click **Connect**. Text, shape, picture, video and composition clips work. The editor then selects the linked clip and opens its Tracking tab.

**Open result** in a linked clip brings you back to the tracked video.

## Link a clip to a track

On a linked clip, the **Link clip** section of the Tracking tab holds the connection:

**Result** – the track the clip follows. Every track of the project is listed, marked **3D** or else **Surface** (object tracks too).

**Follow position** and **Project onto surface** – the two ways to link, as above.

**Place in Preview** – click it, then click on the surface in the Preview where the clip should sit. Works when the tracked video is in the same composition.

**Width**, **Height** and **Rotation** – the size and turn of a projected clip on the surface. On a flat track 1 × 1 fills the tracked area; on a 3D track the clip starts at a fifth of the ground's size. Rotation 0 by default.

**Position & timing** – exact numbers: **Surface X** and **Surface Y** for the place on the surface, **Offset X** and **Offset Y** to shift a following clip, and **Source start** for the moment of the video at which the clip begins, when the video is not in the same composition.

**Unlink** – removes the connection; the clip keeps its normal transform.

In the **Media** panel, each track is an item marked **Track**. **Use** links the selected clips to it straight away, with **Follow position** for flat tracks and **Project onto surface** for 3D tracks, or opens the clip chooser if none is selected. **3D** builds a 3D scene from a 3D track ([3D camera and ground](./Surface-Tracking-3D.md)). Double-click opens the tracked video.

Deleting a track keeps its Media item while other clips still use it.

## Draw a marker on the surface

Under **Overlay**, a surface track can draw a simple marker into the video itself, without a second clip.

**Show overlay** – draws the marker. Off for tracks made with the main **+ Surface**.

**Shape** – **Outline**, **Ellipse** or **Rejected / cross**. **Color**, **Opacity**, **Fill**, **Line width**, **Inset** (how far the marker stays inside the corners) and **Fade (seconds)** set its look: **Opacity** 0 to 1, default 1; **Fill** 0 to 1, default 0; **Line width** 1 to 8, default 2; **Inset** 0 to 0.45, default 0; **Fade** 0 to 2 seconds, default 0. Default shape **Outline**, colour light blue.

**Start here** and **End here** – the part of the video in which the marker shows.

**Occlusion corners** – outline something that covers the surface, then **Save occlusion key**. The marker is hidden behind it. **End occlusion here** ends the cover.

The **Overlay** section has its own frame-by-frame player, its own **+ Surface** and **Surface** list, **Surface corners** with **Save surface key**, **Track backward**, **Track forward**, **First tracked frame**, **Last tracked frame** and **Remove surface**. A track made there starts with the overlay on, in red. The 3D part of the section is described in [3D camera and ground](./Surface-Tracking-3D.md).

## Correct a track

1. Go to the frame where the corners slip.
2. Click **Set area**, drag the corners and click **Apply correction**.
3. Track again from there.

A new pass replaces every frame it covers, also earlier corrections in that part. Set **Start** and **End** so it only covers the frames you want to redo.

## Limits

- Tracking needs a flat area with texture. Plain walls, water, reflections, strong blur and areas that leave the picture lose it.
- One tracking pass covers at most 1,800 frames; continue from its last frame for longer shots.
- Tracking needs the original video. When it is offline, relink it first.
- Live inputs cannot be tracked.

## Technical details

Tracks are stored on the video clip with every tracked frame and published to the Media panel as tracking results. More: [Surface Tracking internals](./Surface-Tracking-Internals.md).
