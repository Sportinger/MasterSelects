# Surface Tracking

Tracking follows something that moves in a video: a wall, a sign, a table top, a person. Then a title, a picture or a mask moves with it.

Everything runs in your browser; the video is not uploaded. Open it on a video clip under **Properties** → **Tracking**.

## Try it: a title on a wall

<!-- picture pending: kind=editor-shot; shows=a street video in the Preview with four tracking corners on a shop sign and a text clip projected onto it, and the Tracking tab with Object & surface, Tracks, + Surface and Use track; callouts=1 Tracking, 2 + Surface, 3 Track →, 4 Project onto surface; state=a street video on V1 and a text clip on V2, the video selected, Properties → Tracking open, one surface track on the sign tracked over three seconds, the text projected onto it; caption=1 — Tracking. 2 — + Surface: four corners around the sign. 3 — Track →. 4 — Project onto surface: the text sticks to the sign. -->

1. Put a video on the timeline and a text clip on the track above it.
2. Select the video and open **Properties** → **Tracking**.
3. Click **+ Surface**. Four corners appear in the Preview. Drag them around a flat area with some texture: a poster, a sign, bricks.
4. Click **Track →**. The Preview shows each frame as it is tracked, and the corners follow the area. Click **← Track** to fill in the time before.
5. Open **Use track** and click **Project onto surface**. Choose the text clip and click **Connect**.
6. The text clip's Tracking tab opens. Click **Place in Preview**, then click on the wall in the Preview. The text now sits on it.

**Tip:** track from a sharp, clear frame, and keep the area small and flat. A bit of texture beats a large, plain surface.

## What you can track

| I want to… | Go to |
|---|---|
| stick a title or picture to a flat surface | [Surfaces](./Surface-Tracking-Surfaces.md) |
| let a clip follow a surface without bending | [Follow position](./Surface-Tracking-Surfaces.md#link-a-clip-to-a-track) |
| follow a person or object with a mask | [Objects](./Surface-Tracking-Objects.md) |
| recover the camera move and the ground in 3D | [3D camera and ground](./Surface-Tracking-3D.md) |
| turn a video into a depth map | [AI Depth Map](./Depth-Estimation.md) |
| track a face for cables or stabilizing | [Face Cables](./effects/face-cables.md) |

## The Tracking tab

On a source video, the tab has these sections:

- **Depth map** – a depth picture of the video ([AI Depth Map](./Depth-Estimation.md)).
- **Face tracking** – precise face points for the Face Cables effect.
- **Object & surface** – the tracks of this video and everything to make and use them.
- **Link clip** – lets this clip itself follow a track.

On a text, shape, picture or composition clip, the tab only offers to link the clip to a track.

Every track is also saved as an item in the **Media** panel, marked **Track**, with **Use** and **3D** buttons. One track can drive many clips.

## Technical details

Tracks are saved with the project, with every tracked frame. More: [Surface Tracking internals](./Surface-Tracking-Internals.md).
