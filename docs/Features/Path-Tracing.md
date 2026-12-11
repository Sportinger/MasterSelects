# Path Tracing

Render the 3D scene with real light: soft shadows, light that bounces between surfaces, reflections, depth of field and yarn that glows where light passes through it. It is made above all for [Weave](./Weave.md) knits and fabrics, and works for models, shapes, pictures on planes and the points of a [Flock](./Flock-Clips.md) too. Switch it on per composition; the normal look is **Raster**.

<figure class="docs-shot docs-compare" data-before="Raster" data-after="Path Traced">

![Compare slider of three grey shapes on a grey floor under one small light: on the Raster side the sphere, cube and ring cast no shadows and seem to hover on the floor; on the Path Traced side long soft shadows fall from the sphere and the ring toward the viewer, darkest where they touch the floor](assets/path-tracing/path-tracing-compare.webp)

<figcaption>One light, the same camera. Path Traced at High, after the image is done: only the path tracer casts shadows between the shapes and the floor.</figcaption>
</figure>

## Try it

1. Open a composition with a 3D scene, for example a clip with [Weave](./Weave.md).
2. Click **Raster** in the preview toolbar. It now reads **Path Traced**.
3. Stop playback and let go of the mouse. The picture gets cleaner by itself; the chip beside the buttons counts the samples and ends with **Done**.
4. For the export, open **Render Quality** in the Export panel and set **3D Engine** to **Path Traced**.

**Tip:** while you work, choose **Draft**: it needs a quarter of Standard's samples, so a still picture is done much sooner. Switch to **High** only for the final look.

## Options

<figure class="docs-shot">

<div class="docs-shot-stage">

![The preview of a path-traced composition with the Endless Knit Band: in the toolbar the button Path Traced, the render scales ½, ⅔ and 1 with ½ active, the quality button Standard, Region and the status chip with the samples so far against the target 256](assets/path-tracing/path-tracing-toolbar.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 796" aria-hidden="true" focusable="false">
<defs><marker id="path-tracing-toolbar-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M105 157 L105 73" marker-end="url(#path-tracing-toolbar-arrow)" />
<circle class="docs-shot-number" cx="105" cy="157" r="18" /><text x="105" y="157" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M175 157 L175 73" marker-end="url(#path-tracing-toolbar-arrow)" />
<circle class="docs-shot-number" cx="175" cy="157" r="18" /><text x="175" y="157" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M301 157 L301 73" marker-end="url(#path-tracing-toolbar-arrow)" />
<circle class="docs-shot-number" cx="301" cy="157" r="18" /><text x="301" y="157" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M377 157 L377 73" marker-end="url(#path-tracing-toolbar-arrow)" />
<circle class="docs-shot-number" cx="377" cy="157" r="18" /><text x="377" y="157" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M472 157 L472 73" marker-end="url(#path-tracing-toolbar-arrow)" />
<circle class="docs-shot-number" cx="472" cy="157" r="18" /><text x="472" y="157" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Path Traced: the engine. 2 — Render scale. 3 — Quality. 4 — Region. 5 — Status: samples so far and the target.</figcaption>
</figure>

### In the preview toolbar

**Path Traced** – switches the 3D scene of the open composition between **Raster** (fast, for working) and **Path Traced**. The choice is saved with the composition. Default Raster.

**Render scale** – **½**, **⅔** or **1**: how sharp the moving picture is. At ½ the path tracer calculates a quarter of the pixels and scales up, which keeps a moving camera fluid. A still picture uses the same scale. Default ½.

**Quality** – how clean a still picture gets: **Draft** (64 samples per pixel, light bounces 4 times), **Standard** (256 samples, 8 bounces) or **High** (1024 samples, 12 bounces). Each click goes to the next one. **Custom** appears when a project holds other values. Default Standard.

**Region** – drag a rectangle over the preview: only that part gets cleaner, the rest keeps the quick picture. Good for judging one detail without waiting for the whole frame. **Esc** cancels while you draw; a click without dragging, or the button, clears the region. Off by default.

**Status** – what the path tracer is doing: **Realtime** while things move, samples so far against the target while it gets cleaner (`64 / 256 spp`), **Denoising**, then **Done**. Hover it for the picture size and the graphics memory. A red **Raster fallback** means the scene could not be path traced; hover it for the reason.

### Physical Camera

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![Properties, Transform of a camera clip with the opened Physical Camera section: Exposure 0 EV, Tone Mapping Auto, f-Stop 0 with the Depth of Field row reading Off, Focus Distance 0 and Shutter 0°](assets/path-tracing/path-tracing-physical-camera.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 313" aria-hidden="true" focusable="false">
<defs><marker id="path-tracing-physical-camera-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M32 77 L116 77" marker-end="url(#path-tracing-physical-camera-arrow)" />
<circle class="docs-shot-number" cx="32" cy="77" r="18" /><text x="32" y="77" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M32 117 L116 117" marker-end="url(#path-tracing-physical-camera-arrow)" />
<circle class="docs-shot-number" cx="32" cy="117" r="18" /><text x="32" y="117" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M32 158 L116 158" marker-end="url(#path-tracing-physical-camera-arrow)" />
<circle class="docs-shot-number" cx="32" cy="158" r="18" /><text x="32" y="158" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M32 240 L116 240" marker-end="url(#path-tracing-physical-camera-arrow)" />
<circle class="docs-shot-number" cx="32" cy="240" r="18" /><text x="32" y="240" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M32 280 L116 280" marker-end="url(#path-tracing-physical-camera-arrow)" />
<circle class="docs-shot-number" cx="32" cy="280" r="18" /><text x="32" y="280" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Exposure. 2 — Tone Mapping. 3 — f-Stop: depth of field. 4 — Focus Distance. 5 — Shutter: motion blur.</figcaption>
</figure>

The camera clip's **Physical Camera** section in **Properties → Transform** works like a real lens. Its switch turns all of it off. Every value except Tone Mapping takes keyframes.

**Exposure** – makes the whole picture brighter or darker in stops, like the exposure of a camera. +1 doubles the light. −8 to 8 EV on the slider, up to ±16 typed, default 0 EV.

**Tone Mapping** – how very bright light is brought into the picture. **Standard** cuts it off, like the plain raster look. **AgX** and **ACES** roll bright light off softly, like film; **Neutral** does so with fewer colour shifts. **Auto** uses Standard for Raster and AgX for Path Traced. Default Auto.

**f-Stop** – depth of field. 0 is off: everything is sharp. A low number such as 1.4 gives a very shallow focus, 8 keeps much in focus. 0 to 22 on the slider, up to 64 typed, default 0. The **Depth of Field** row below says whether it is on.

**Focus Distance** – how far from the camera the picture is sharp, in scene units (the default camera frame is 2 units tall). 0 focuses on the point the camera looks at. 0 to 20 on the slider, up to 100 000 typed; default 0.

**Shutter** – motion blur, as the angle of a film camera's shutter. 180° is the classic film look, 360° the longest blur. 0° is off. Motion blur shows in the export; a Raster export needs **Sub-Samples** above 1 for it. 0 to 360°, default 0°.

### In the export

The **Render Quality** section of the Export panel (in video and image export) decides how the 3D scene is rendered into the file.

**3D Engine** – **Raster**, **Path Traced**, or **Composition**, which follows the toolbar button of the composition and shows as "Composition (Raster)" or "Composition (Path Traced)". Default Raster.

**Sub-Samples** (Raster) – how many slightly shifted renders are averaged per frame. More gives smoother edges and, with an open Shutter, motion blur. 1 to 256, default 1.

**Samples** (Path Traced) – samples per pixel of each frame. More means less grain and more time. 1 to 65 536, default 256.

**Adaptive** – stops sampling a pixel once it is clean enough, after at least 16 samples. 0 samples every pixel fully; a higher value stops sooner and saves time on calm areas such as walls. 0 to 1, default 0.

**Time Limit** – the longest a frame may take, in seconds. 0 is no limit. A frame that hits the limit is no longer exactly reproducible. 0 to 3600 s, default 0.

**Denoise** – **AI denoise (OIDN)** removes the last grain after sampling. On by default.

## What the preview does

While the camera, the scene or the timeline moves, the path tracer draws a quick, slightly soft picture at the render scale; on a slow graphics card it lowers its resolution further to stay fluid. As soon as everything holds still, the picture gets cleaner from the middle outwards, sample by sample. After 16 samples the AI denoiser shows a clean first impression; at the target it denoises once more.

Fine Weave fibres thin out while the view moves and are all back in a still picture and in the export.

**What is path traced:** Weave yarn, models, shapes, pictures on planes, **Voxel Relief** nodes ([3D scenes with nodes](./Node-3D-Scenes.md#voxel-relief)) and the points of a Flock. Gaussian splats, face cables and a Flock's lines, bodies and markers are drawn the normal way on top, at the right depth.

Pictures on planes show their texture as it is, like in Raster. A **Surface Material** node with Roughness or Metallic turns a plane into a lit surface.

## Look of yarn and surfaces

Two nodes set how things react to light:

- **Fiber Material** gives yarn a physical fibre look: Wool, Cotton, Silk, Synthetic or Hair, with colour, roughness along and across the fibre, shine and fuzz. Details: [Weave](./Weave.md).
- **Surface Material** gives models, shapes and planes **Roughness**, **Metallic** and **Emission**.

## Limits

- Path tracing is slow. On a fast laptop graphics card a 1080p frame with 256 samples and denoise takes about two to four minutes for a dense knit. Try **Draft** and **Adaptive** first.
- A moving camera at render scale ½ runs at about 30 frames per second on a fast laptop card with a knit scene, at ⅔ about 20.
- A scene too large for the graphics card (too many fibres or more than 512 materials) falls back to Raster and says so in the status.
- **Region** only works for the preview. The export always renders the whole frame.
- A new light is 2 units across, wider than a small scene of shapes. Path traced shadows then get so soft that they almost disappear. For clear shadows set the light's **Diameter** in its **Light** tab to about 0.3 and raise **Intensity** to about 20 to keep the brightness.
- The same light looks different in the two engines: Raster shows a hard bright spot and dark sides, Path Traced a brighter, more even picture with light bouncing off the floor. Set up the lighting in the engine you export with.

## Technical details

- Same frame, same picture: the export adds samples in fixed batches, so a frame renders identically every time unless it hits the Time Limit.
- With an open Shutter, a Path Traced export averages up to 8 moments per frame; a Raster export one moment per sub-sample.
- It runs on the graphics card through WebGPU in the browser, with no special ray-tracing hardware.
- Export progress shows samples, denoise and encoding with the remaining time.
- **For developers:** [Path tracing internals](./Path-Tracing-Internals.md) · [Export internals: render quality](./Export-Internals.md#render-quality)
