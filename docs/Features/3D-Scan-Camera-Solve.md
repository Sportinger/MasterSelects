[Back to Browser 3D Scan](./3D-Scan.md)

# Camera Solve

Find out how the camera moved in a video, then use that motion: a 3D camera that flies exactly like the real one, so 3D objects sit in the shot, or a steadier version of the clip. It runs in the browser; no frame is uploaded.


## Try it

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The 3D Scan panel in the Camera Solve tab after a finished solve of a 6 s dolly shot: Samples and Resolution on Balanced, the timeline source with the three steps, 48 poses, the vertical field of view and the length, and the boxes Create 3D camera and Stabilize source clip](assets/3d/camera-solve-result.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 554" aria-hidden="true" focusable="false">
<defs><marker id="camera-solve-result-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M320 52 L236 52" marker-end="url(#camera-solve-result-arrow)" />
<circle class="docs-shot-number" cx="320" cy="52" r="18" /><text x="320" y="52" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M22 105 L106 105" marker-end="url(#camera-solve-result-arrow)" />
<circle class="docs-shot-number" cx="22" cy="105" r="18" /><text x="22" y="105" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M356 22 L356 91" marker-end="url(#camera-solve-result-arrow)" />
<circle class="docs-shot-number" cx="356" cy="22" r="18" /><text x="356" y="22" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M405 79 L489 79" marker-end="url(#camera-solve-result-arrow)" />
<circle class="docs-shot-number" cx="405" cy="79" r="18" /><text x="405" y="79" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M199 297 L283 297" marker-end="url(#camera-solve-result-arrow)" />
<circle class="docs-shot-number" cx="199" cy="297" r="18" /><text x="199" y="297" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — The Camera Solve tab. 2 — Samples. 3 — Resolution. 4 — Solve selected clip. 5 — Add camera track.</figcaption>
</figure>

1. Select a video clip on the timeline. Choose a shot where the camera moves through a still scene.
2. Open **View → Panels → 3D Scan** and click the **Camera Solve** tab.
3. Leave **Samples** and **Resolution** on Balanced and press **Solve selected clip**. A small progress pill shows the work, also when you switch panels.
4. Press **Add camera track**. A camera clip appears whose position and rotation follow the real camera.
5. Right-click an empty spot of the timeline, add a cube with **Add Layer → 3D → Cube** and play: it stays in place in the shot.

**Tip:** a camera that moves sideways through the scene solves better than one that only turns on the spot.

## Options

**Samples** – how many frames of the clip are compared. **Fast - 24**, **Balanced - 48**, **Detailed - 72** or **Maximum stable - 96**; never more than the clip has frames and never fewer than 8. More samples follow quick moves better and take longer; between the samples the camera is filled in smoothly. Default Balanced - 48.

**Resolution** – how large the frames are. In each choice the first number is the size used to match points, the second the size the frames are taken at. **Efficient - 512 / 960 px**, **Balanced - 720 / 1600 px**, **High - 960 / 1920 px** or **Full source / 960 px solve** (the frames at full size, up to 8192 px, matched at 960 px). Larger finds more detail and is slower. Default Balanced.

**Solve selected clip** – runs the solve on the selected clip, from its in to its out point. While it runs, the section shows the cameras and points found and the time taken; while frames are taken, it counts them. Afterwards it shows the number of camera poses, the field of view and the length. **Cancel** stops it, **Reset** clears a failed one.

## Use the result

**Add camera track** – adds a camera clip with position and rotation keyframes. Single bad frames are smoothed out, and every keyframe sits exactly on a frame of the clip.

**Strength** and **Stabilize timeline clip** – steadies the source clip with position, roll and crop keyframes. **Strength** decides how much of the shake goes: 0 to 100 %, default 75 %. It is one undo step, and you can delete the keyframes to get the original back.

**Use this solved COLMAP dataset for Gaussian Splat training** – hands the same pictures and cameras to the **Gaussian Splat** tab, so you can [train a scan](./3D-Scan.md#train-the-scan) without solving again.

The result is saved with the project and comes back after a reload. A solve that was still running has to be started again.

## Limits

- The solve needs a still scene: people walking through the shot, water or a turning stage confuse it.
- It is a quick solve for scans and camera tracks, not a full desktop match-move program.

## Technical details

- Frames come from the clip's own source times, so samples and keyframes land on exact frames when the frame rate is known.
- A marker on the ground of a video uses the same solver in **Properties → Tracking**: [Surface Tracking](./Surface-Tracking-3D.md#3d-camera-and-ground-mesh).
- **For developers:** [3D Scan internals](./3D-Scan-Internals.md)
