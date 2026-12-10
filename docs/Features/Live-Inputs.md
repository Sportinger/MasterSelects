# Live Inputs

A live input brings a camera, a capture card, a shared screen or the preview itself into your composition as a clip, live. Use it to mix a stage camera into projections, to show a laptop screen, or to build video feedback. You make one with **Live Input...** in the Media panel; on its clip, **Source**, **Input**, **Device** and **Apply & Connect** in the Transform tab choose and switch what it shows.

You need a browser that may use your camera or share your screen; it asks for permission the first time.

<!-- picture pending: kind=editor-shot; shows=a camera live input as a clip on the timeline, its Live Input controls in the Transform tab and the live picture in the preview; callouts=1 Live Input..., 2 Source, 3 Input, 4 Device, 5 Apply & Connect; state=a project with a connected webcam live input in the Media panel, placed on video track 1 and selected, Properties on Transform, the Media panel Add menu open; caption=1 — Live Input...: in the Add menu of the Media panel. 2 — Source: the live source of the clip. 3 — Input: the kind of source. 4 — Device: which camera. 5 — Apply & Connect: switches to the new source. -->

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

Below it, **Live Input** shows **Connected** or **Disconnected** and the same choices as the new-input window:

**Input** – the kind of source: screen, window or tab, a camera, or composition feedback. It shows the input's current kind.

**Device** – the camera, for **Camera or capture device**.

**Apply & Connect** – switches to the chosen source. The change reaches every clip of the same Media panel item, in every composition.

Double-clicking a disconnected live input in the Media panel connects it again too.

### Reconnect after a reload

The browser forgets capture permissions when the page reloads. When you open a project whose timelines use live inputs, a note says how many live sources are offline. **Reconnect all live sources** connects them one after another with the sources saved in the project; the **×** closes the note. If one fails, the note names it and why.

While no clip is selected, Properties also opens its **Live** tab, whose badge counts the offline inputs. It lists **Reconnect after project load**: one **Reconnect** button for each live input that is used on a timeline. Inputs nobody uses are left alone. A screen, window or tab opens the browser's sharing picker again each time. Composition feedback needs no permission and comes back by itself.

When a camera is unplugged or you stop sharing, the input becomes disconnected. Connect it again with **RECONNECT** or **Apply & Connect**.

## Composition feedback

<!-- picture pending: kind=doc-clip-loop; shows=a composition feedback clip scaled to 95 % and rotated by 3°, with a moving text clip, building a spiral of trails; callouts=none; state=a composition with a text clip moving left to right on track 1 and a composition feedback live input on track 2, Scale 95 %, Rotation 3°, Opacity 90 %; caption=Feedback scaled to 95 % and turned by 3°: each frame shows the last one, a little smaller, so the text leaves a spiral. -->

A feedback input shows the last frame of the preview inside the next one. It never draws the composition inside itself; it reuses what was just on screen. Scale it a little smaller, turn it a few degrees, fade it or add an effect, and you get trails, tunnels and echoes that build up frame by frame.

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
- Composition feedback captures the previous presented preview frame. On Linux it uses the software canvas decision (`prefersSoftwareTimelineCanvas()`) and a 2D mirror capped at 8192 pixels per side ([Linux Mesa GPU](./Linux-Mesa-GPU.md)).
- Code: `src/components/panels/media/LiveInputDialog.tsx`, `src/components/panels/properties/LiveInputTab.tsx`, `src/components/panels/properties/transformTab/SourceSection.tsx`, `src/services/mediaRuntime/liveInputConnection.ts`, `src/services/liveInputTimeline.ts`.

Related: [Screen Capture](./Screen-Capture.md) records a screen into a file · [Media Panel](./Media-Panel.md) · [Export](./Export.md)
