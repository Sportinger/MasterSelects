# Browser 3D Scan

Turn photos or a video of an object into a 3D scan, a Gaussian splat, right in the browser. Walk slowly around something that holds still, drop the pictures into the **3D Scan** panel, and the editor finds where each picture was taken and learns the scan on your graphics card. Nothing is uploaded.

**You need:** for the training, a browser with WebGPU on a graphics chip that supports "subgroups"; the panel's status line names your graphics chip and says when it cannot train. Without it you still get the camera solve and the rough preview, and you can import finished splats. Open a project first, so your photos are saved with it.


## Try it

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The 3D Scan panel in the Gaussian Splat tab: the three workflow steps on the left, a list of source photos taken from a video clip, camera poses solved, and the Gaussian splat training section with the Preset list on Draft](assets/3d/scan-gaussian-splat.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 581" aria-hidden="true" focusable="false">
<defs><marker id="scan-gaussian-splat-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 31 L106 31" marker-end="url(#scan-gaussian-splat-arrow)" />
<circle class="docs-shot-number" cx="22" cy="31" r="18" /><text x="22" y="31" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M555 148 L555 64" marker-end="url(#scan-gaussian-splat-arrow)" />
<circle class="docs-shot-number" cx="555" cy="148" r="18" /><text x="555" y="148" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M39 116 L123 116" marker-end="url(#scan-gaussian-splat-arrow)" />
<circle class="docs-shot-number" cx="39" cy="116" r="18" /><text x="39" y="116" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M152 388 L236 388" marker-end="url(#scan-gaussian-splat-arrow)" />
<circle class="docs-shot-number" cx="152" cy="388" r="18" /><text x="152" y="388" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M282 449 L366 449" marker-end="url(#scan-gaussian-splat-arrow)" />
<circle class="docs-shot-number" cx="282" cy="449" r="18" /><text x="282" y="449" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — The Gaussian Splat tab. 2 — + Add photos. 3 — Camera poses: solved. 4 — Preset. 5 — Start GPU training.</figcaption>
</figure>

1. Open **View → Panels → 3D Scan**. The **Gaussian Splat** tab is open.
2. Drop 30 to 100 photos of an object into the panel, or a video of a slow walk around it. **+ Add photos** opens a file dialog instead.
3. Press **Solve camera poses locally**. The panel finds where each picture was taken.
4. Leave **Preset** on **Draft** and press **Start GPU training**. After a few seconds the scan appears on a new track of the timeline and gets sharper while it trains.
5. When it is done, the finished scan is in Media as `<name>-trained.ply`.

**Tip:** take pictures from all around, with much overlap between neighbours, the object still and fully in the frame, and even light. Blurry or very small pictures make a poor scan.

## Bring in your pictures

The buttons at the top of the panel, from left to right:

**Import splat** – adds a finished splat file (`.ply`, `.compressed.ply`, `.splat`, `.ksplat`, `.spz`, `.sog`, `.lcc` or a ZIP) straight to Media.

**Dataset** – opens a ZIP with a ready COLMAP dataset (`images/` and `sparse/0/`, binary or text), for example from desktop photogrammetry. You can also drop the ZIP onto the panel. **Media ZIP** appears when a ZIP is in your Media panel and opens the newest one.

**Timeline** – takes frames from the video clip selected on the timeline, only from its trimmed part.

**+ Video** – takes 60 frames (24 on a phone) from a video at its full resolution, portrait videos included.

**+ Add photos** – JPEG, PNG, WebP, AVIF, HEIC or HEIF. Duplicates and files of other types are skipped. Pictures the browser cannot open, and pictures below 720p or 0.8 megapixels, stay in the list with a warning; unreadable ones are left out of the solve.

**Source photos** lists every picture with its size and a mark: a tick when it is good, a warning when it needs attention (hover it for the reason). The × removes one, the bin clears all.

Your pictures are saved in the open project as soon as you add them, each video frame as soon as it is taken. After a reload the list comes back. Without an open project the panel says that the photos only live in memory.

## Find the cameras

**Solve camera poses locally** – compares the pictures, finds the same points in neighbouring ones and works out where the camera stood for each. The button works once at least 20 pictures are marked good. The section shows how many cameras and points it found. **Cancel** stops it; it also keeps running when you switch panels.

The result is a COLMAP dataset, saved with the project. The second step on the left then reads **COLMAP ready**.

## Train the scan

**Preset** – how long and how fine the training is.

| Preset | Steps | Pictures used | Up to |
|---|---|---|---|
| **Draft** | 500 | every 4th, at most 48, 720 px | 40 000 splats |
| **Mobile** | 1 200 | every 3rd, at most 72, 720 px | 60 000 splats |
| **Balanced** | 3 000 | every 2nd, at most 120, 960 px | 100 000 splats |
| **Quality** | 6 000 | every one, at most 180, 1080 px | 120 000 splats |

The pixel size is the long side of each picture during training.

Draft is quick but rough: fine detail and views away from where you walked stay poor. Default Draft; on a phone or tablet Mobile.

**Create rough preview on timeline** – puts the points the camera solve found onto the timeline as a splat, at once. It shows whether the cameras and the framing are right; it is not a trained scan and looks much coarser.

**Start GPU training** – learns the scan on your graphics card. The first time it loads the training engine (about 6.4 MB). The scan appears on a new track with a **Training Camera** at the first photo's position, and updates about every five seconds while the timeline shows it. Orbit and keyframe the preview camera meanwhile; the update does not touch it.

While it trains, the panel shows steps, splats, views and **PSNR** (higher means the scan matches the photos better).

**Pause** stops the training and keeps it; **Resume** continues. **Cancel** ends it. **Show on timeline** brings back the live scan after you deleted it from Media.

When the training is done, the finished scan replaces the live one in Media as `<name>-trained.ply`. If no clip shows it, **Add splat to Media** puts it there and on the timeline.

The training saves its progress in the project about every 15 seconds. After a reload it comes back paused; **Resume** goes on from the last save. Changed photos start it fresh.

## Limits

- Training needs a lot of graphics memory and heats the device. On a phone or tablet it works only where the graphics chip has subgroups; there **Mobile** is preselected.
- The camera solve is a quick one for scans, not a full desktop photogrammetry program. Scenes with too little overlap or moving subjects fail.
- A scan from a short walk only looks right from the directions you photographed.
- Only the first live snapshot and the finished scan go into Media; the updates in between are not saved.
- In a panel narrower than about 520 pixels, **Import splat** and the step list on the left are hidden. Widen the panel to see them.

## Find your way

| I want to… | Page |
|---|---|
| track the camera of a video or stabilize it | [Camera Solve](./3D-Scan-Camera-Solve.md) |
| work with the finished splat | [Gaussian splats](./Gaussian-Splats.md) |
| put a marker on the ground of a video | [Surface Tracking](./Surface-Tracking-3D.md#3d-camera-and-ground-mesh) |

## Technical details

- Everything runs in the browser: frame extraction, camera solving with OpenCV.js (about 13 MB, loaded on first use) and training with the open-source Brush engine (about 26 MB unpacked).
- Source photos are saved under `RAW/scan-sources/`, solved datasets and training checkpoints as project data.
- **For developers:** [3D Scan internals](./3D-Scan-Internals.md)
