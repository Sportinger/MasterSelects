# Live Inputs

A live input brings a camera, a capture card, a shared screen or the preview itself into your composition as a clip, live. Use it to mix a stage camera into projections, to show a laptop screen, or to build video feedback. You make one with **Live Input...** in the Media panel; on its clip, **Source**, **Input**, **Device** and **Apply & Connect** in the Transform tab choose and switch what it shows.

You need a browser that may use your camera or share your screen; it asks for permission the first time.

<figure class="docs-shot">

<div class="docs-shot-stage">

![A camera live input placed on video track 1 and selected: the preview shows the camera picture of a dancer, the Source row in the Transform tab reads Stage camera, and the Select Live Source window opened from it shows Source set to Camera or capture device, the Device list and Connect](assets/live-inputs/live-input-camera.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="live-input-camera-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M894 164 L894 80" marker-end="url(#live-input-camera-arrow)" />
<circle class="docs-shot-number" cx="894" cy="164" r="18" /><text x="894" y="164" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M311 300 L395 300" marker-end="url(#live-input-camera-arrow)" />
<circle class="docs-shot-number" cx="311" cy="300" r="18" /><text x="311" y="300" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M311 344 L395 344" marker-end="url(#live-input-camera-arrow)" />
<circle class="docs-shot-number" cx="311" cy="344" r="18" /><text x="311" y="344" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M697 375 L613 375" marker-end="url(#live-input-camera-arrow)" />
<circle class="docs-shot-number" cx="697" cy="375" r="18" /><text x="697" y="375" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Source: the live source of the clip; click it to choose another. 2 — Source: the kind of source. 3 — Device: which camera. 4 — Connect: switches to the new source.</figcaption>
</figure>

## Try it

1. In the Media panel, open **Add** and choose **Live Input...**.
2. Under **Source**, choose **Camera or capture device**, pick the camera under **Device** and press **Create**. Your browser asks for permission once.
3. Drag the new item from the Media panel onto a video track. The preview shows the camera, also while playback is stopped.
4. Scale, crop, fade or add effects to the clip like any video clip.

**Tip:** make one live input per camera. Each has its own connection, so several cameras, capture cards and screens play side by side on their own tracks.

## Options

### New Live Input

**Live Input...** in the **Add** menu of the Media panel opens the **New Live Input** window.

**Source** – where the picture comes from. Default **Screen, window, or browser tab**.

- **Screen, window, or browser tab** – the browser's sharing picker opens; choose what to show. Good for a laptop's slides or a browser window.
- **Camera or capture device** – a webcam, a capture card or any other video device the browser sees.
- **Current composition feedback** – the preview of the open composition, one frame late. See [Feedback](#composition-feedback). Greyed out until a composition is open.

**Device** – for a camera: **Default video device** (the default) or a device by name. Names show once the browser has permission.

**Create** connects the source and adds the item to the Media panel; **Cancel** or **Esc** closes the window. If the source cannot be opened, the window says why and stays open.

### In the Transform tab

Select a live input clip and open **Transform** in Properties. The **Source** row shows the name of the live source; click it to choose another one in **Select Live Source** and press **Connect**. While the source is not connected, the row reads **RECONNECT**: click it to connect again.

**Select Live Source** has the same choices as the new-input window, **Source** and **Device**. **Connect** switches to the chosen source. The change reaches every clip of the same Media panel item, in every composition.

Double-clicking a disconnected live input in the Media panel connects it again too.

### Reconnect after a reload

The browser forgets capture permissions when the page reloads. When you open a project whose timelines use live inputs, a note says how many live sources are offline. **Reconnect all live sources** connects them one after another with the sources saved in the project; the **×** closes the note. If one fails, the note names it and why.

While no clip is selected, Properties also opens its **Live** tab, whose badge counts the offline inputs. It lists **Reconnect after project load**: one **Reconnect** button for each live input that is used on a timeline. Inputs nobody uses are left alone. A screen, window or tab opens the browser's sharing picker again each time. Composition feedback needs no permission and comes back by itself.

When a camera is unplugged or you stop sharing, the input becomes disconnected. Connect it again with **RECONNECT** or **Apply & Connect**.

## Composition feedback

<figure class="docs-shot docs-clip">
<video src="assets/live-inputs/composition-feedback.mp4" poster="assets/live-inputs/composition-feedback.webp" width="1280" height="1024" autoplay muted loop playsinline preload="none" aria-label="The preview while the composition plays: the white word ECHO circles around the middle, and behind it the earlier frames trail as smaller, turned copies that fade into a spiral"></video>
<figcaption>Feedback scaled to 95 % and turned by 3°: each frame shows the last one, a little smaller, so the text leaves a spiral.</figcaption>
</figure>

A feedback input shows the frame the composition rendered one frame earlier inside the next one. It never draws the composition inside itself. Scale it a little smaller, turn it a few degrees, fade it or add an effect, and you get trails, tunnels and echoes that build up frame by frame.

Preview playback and export produce the same trail: each composition frame, at the composition's frame rate, feeds the next one. An export starts with an empty trail at its first frame and builds it from its own exported frames, at the export resolution. A seek, a loop jump, a step backwards and an edit of the timeline clear the trail; a paused frame keeps it unchanged. When the preview cannot render every frame during playback, its trail is coarser than the export's.

A feedback input belongs to the composition it was made in and works only on that composition's timeline. To use feedback in another composition, duplicate the Media panel item first; the editor refuses to bind a shared item to feedback while another composition uses it.

## Limits

- **Picture only.** A camera's or a shared tab's sound is not added to the timeline.
- **Export runs in real time.** An export range that holds a live input, also inside a nested composition, switches to the Precise method and records the input as it plays, at its own size and rotation. It cannot repeat past live frames; record the source first when you need the same result twice. A disconnected input, or one that has not shown a first frame yet, stops the export with a message.
- **Permissions.** The browser asks for each screen, window or tab after every reload.
- Deleting the item, opening another project or making a new one stops the camera or the sharing.

## Technical details

- A project saves only what source to use and the input's id; the stream itself, its video element and the feedback canvas stay in the running editor (`liveInputRuntime`) and are never written into project data. Saved device ids come back as settings; the stream is opened again through the reconnect controls.
- The Media panel shows a connected input through the browser's own video element, so a camera preview keeps its native frame rate without a second stream or decoder. While visible, it also drives the editor's frame requests, so iPad Safari does not drop into a slow idle check.
- When exactly one unchanged 2D camera or screen input is visible, the preview shows the browser's video directly. Effects, masks, transforms, several visual layers, transparency checks, export and 3D use the GPU compositor. A live 3D plane takes its size from the orientation-aware staging surface, so rotating an iPad updates the plane's shape; when WebKit freezes the old surface after a rotation, the same stream is attached again without asking for camera permission.
- The renderer keeps the previous rendered frame itself, one memory per composition, separately for the preview and for an export. Separate preview targets (layer-filtered outputs, panels with their own viewport) and the worker render modes (a developer setting) do not keep this memory: they show the feedback layer from the capture of the main preview canvas and log a notice once. For that capture, Linux uses the software canvas decision (`prefersSoftwareTimelineCanvas()`) and a 2D mirror capped at 8192 pixels per side ([Linux Mesa GPU](./Linux-Mesa-GPU.md)).
- Code: `src/components/panels/media/LiveInputDialog.tsx`, `src/components/panels/properties/LiveInputTab.tsx`, `src/components/panels/properties/transformTab/SourceSection.tsx`, `src/services/mediaRuntime/liveInputConnection.ts`, `src/services/liveInputTimeline.ts`.

Related: [Screen Capture](./Screen-Capture.md) records a screen into a file · [Media Panel](./Media-Panel.md) · [Export](./Export.md)
