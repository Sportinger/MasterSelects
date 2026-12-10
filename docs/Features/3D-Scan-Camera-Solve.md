[Back to Browser 3D Scan](./3D-Scan.md)

# Camera Solve

Find out how the camera moved in a video, then use that motion: a 3D camera that flies exactly like the real one, so 3D objects sit in the shot, or a steadier version of the clip. It runs in the browser; no frame is uploaded.


## Try it

<!-- picture pending: kind=editor-shot; shows=the 3D Scan panel in the Camera Solve tab after a finished solve: Samples and Resolution, the timeline source, the three steps and the two result boxes Create 3D camera and Stabilize source clip; callouts=1 Camera Solve, 2 Samples, 3 Resolution, 4 Solve selected clip, 5 Add camera track; state=a project with a 10 s hand-held video on the timeline, the clip selected, Samples Balanced, Resolution Balanced, solve finished; caption=1 — The Camera Solve tab. 2 — Samples. 3 — Resolution. 4 — Solve selected clip. 5 — Add camera track. -->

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
