# 3D camera and ground

From a short piece of video, the editor can work out how the camera moved and the rough shape of the ground in front of it. Then clips sit on uneven ground, or you continue in a [3D scene](./3D-Scan.md). First steps: [Surface Tracking](./Surface-Tracking.md).

The result is an estimate. It has no real-world scale, and small stones or covered ground stay unresolved.

## Try it

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Preview in 3D view with the reconstruction of the opera house dolly shot as a coarse wireframe of 11 triangles, and the Tracking tab with the 3D track, the Video and 3D buttons, Reconstruct and Create 3D scene.](./assets/tracking/ground-3d.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 715" aria-hidden="true" focusable="false">
<defs><marker id="ground-3d-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M990 193 L906 193" marker-end="url(#ground-3d-arrow)" />
<circle class="docs-shot-number" cx="990" cy="193" r="18" /><text x="990" y="193" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M995 485 L935 485" marker-end="url(#ground-3d-arrow)" />
<circle class="docs-shot-number" cx="995" cy="485" r="18" /><text x="995" y="485" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M895 293 L811 293" marker-end="url(#ground-3d-arrow)" />
<circle class="docs-shot-number" cx="895" cy="293" r="18" /><text x="895" y="293" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M922 598 L838 598" marker-end="url(#ground-3d-arrow)" />
<circle class="docs-shot-number" cx="922" cy="598" r="18" /><text x="922" y="598" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — + 3D. 2 — Reconstruct. 3 — The 3D view of camera and ground. 4 — Create 3D scene.</figcaption>
</figure>

1. Select a video with a moving camera and open **Properties** → **Tracking**.
2. Go to a sharp frame and click **+ 3D**. Four corners appear. **Start** and **End** should cover two seconds before and after the playhead, but today they cover the whole clip; set them to that range yourself. On video above 45 frames per second, keep the range to at most 180 frames.
3. Drag the corners around a textured part of the ground and click **Reconstruct**.
4. Click **3D** to see the solved camera path and ground; **Video** goes back to the picture.
5. Open **Use track** and click **Create 3D scene**.

The new composition holds the solved camera and the ground as a 3D model. It opens in its own tab.

## Options

**+ 3D** – starts a surface track with a four-second range around the playhead, ready for **Reconstruct**. It is listed as **Surface** until it is reconstructed. **Reconstruct** also works on any other surface track.

**Reconstruct** – solves the camera and a coarse ground for the range between **Start** and **End**. The range needs 8 to 180 frames and must include the playhead. **Cancel** stops and keeps the previous result.

**Video** and **3D** – what the Preview shows: the video, or an orbit view of the camera path and ground. In the orbit view, drag to turn, **Shift**-drag to move, scroll to zoom; the arrow keys and **Home** work too. To see the ground on the video, switch on **Show overlay** and **Show mesh wireframe** under **Overlay**.

**Create 3D scene** – builds a composition with a **Solved Camera** track and a **Terrain Mesh** track. If the lens cannot be copied exactly, the button reads **Create 3D scene · approximate lens**; its tooltip says how many pixels the scene camera may be off, and the camera track is called **Approximate Camera**. The track itself keeps the full lens. The **3D** button of the track in the Media panel does the same.

**Project onto surface** – links a clip to the ground, as for flat surfaces ([Link a clip to a track](./Surface-Tracking-Surfaces.md#link-a-clip-to-a-track)).

**Import 3D** – loads a camera and ground made outside the editor, as a `.msterrain.json` file of up to 100 MB. It replaces the 3D data of the selected surface track, or makes a new track when none is selected. The file must name the same video file.

## 3D camera and ground mesh

The **Overlay** section of a surface track holds the same solve with more control, under **3D camera & ground mesh**.

**Source start** and **Source end** – the range to solve, in seconds of the video.

**Solve 3D camera + mesh** – solves the range; **Cancel 3D solve** stops it. The line under it counts the solved camera frames, points, triangles and how well they fit the picture, in pixels.

**Projection** – **Planar track** uses the flat surface, **3D ground mesh** puts the marker on the solved ground.

**Show mesh wireframe** – draws the ground as lines on the video, to see where it is missing. Needs **Show overlay** on.

**Inspect 3D geometry** – an orbit view of the mesh and the camera path.

Only frames with a solved camera show the projection; the others show nothing.

## Detailed ground and footprints

For detailed ground, made with photogrammetry outside the editor, use **Dense reconstruction** under **Overlay**:

**Import camera + mesh…** and **Import from URL** – load a reconstruction file from disk, or type its `http` or `https` address in **Reconstruction URL** and click **Load reconstruction**. The server must allow downloads from other sites; after 60 seconds the download stops.

**Trace footprint on this frame** – pause where a shoe rests on the ground and click 3 to 32 points around its sole. **Capture contact footprint** places the footprint; it shows from one second before the contact until the contact frame. **Start here** on an earlier frame shows it sooner.

**Across ground**, **Along ground**, **Marker width**, **Marker length**, **Marker rotation** – move and size the marker on the ground.

**Duplicate marker on this mesh**, **Use standard marker shape** and **Hiking sole tread** – copy the marker, go back to the simple shape, or add a drawn tread.

A file with a footprint sequence adds a list of future steps. **Footstep** picks one; **Shoe width**, **Shoe length**, **Shoe rotation** and **Contact time** adjust it. **Show steps ahead (seconds)** sets how early they appear (0.1 to 10, default 3).

**Decision HUD** and **Scenic HUD interlude** switch the drawn steps to an animated decision display; its scores and the drop in metres are made up for the look. **Create editable terrain prototype** turns the selected step, **Create full editable HUD** all steps, into editable compositions.

## Limits

- **Reconstruct** handles 8 to 180 frames; its ground has at most 72 points and 128 triangles and shows holes where it found nothing.
- Scale is relative, not metres, and the up direction is not measured.
- A lens with strong distortion gives an approximate scene camera.
- The editor does not make detailed reconstructions itself; it imports them.
- Imports are limited to 100 MB and must belong to the same video file.

## Technical details

The solve runs in the browser on the decoded frames. More: [Surface Tracking internals](./Surface-Tracking-Internals.md).
