# Image Mode

The **Image** workspace edits still pictures with layers, the way a photo editor does: stack photos, text and colour layers, blend them, mask them, add effects and save a PNG. Use it for posters, thumbnails, title cards or a still for the stage.

## Try it

1. Click **Image** in the workspace bar at the bottom.
2. In **Layers**, press **New image**, choose a **Size** such as **Full HD 1920 × 1080** and a **Background**, and press **Create image**.
3. Drop a photo from your computer onto the Layers panel. It becomes a layer.
4. Add a text layer with **Add text layer** and write your title in Properties.
5. Press **Save as PNG**.

**Tip:** right-click a photo in the Media panel and choose **Edit as Image**: you get an image at the photo's size with the photo as its first layer.

## The workspace

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Image workspace with a Full HD poster: a harbour photo tinted orange by a colour layer in Multiply mode and the white title HARBOR NIGHTS on top; at the left the Tools strip, in the middle the canvas with pixel rulers, at the right the Layers panel with Text, the colour layer, the photo and Background, the text layer selected](assets/image/image-poster.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="image-poster-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M115 316 L31 316" marker-end="url(#image-poster-arrow)" />
<circle class="docs-shot-number" cx="115" cy="316" r="18" /><text x="115" y="316" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M501 552 L501 468" marker-end="url(#image-poster-arrow)" />
<circle class="docs-shot-number" cx="501" cy="552" r="18" /><text x="501" y="552" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M688 177 L772 177" marker-end="url(#image-poster-arrow)" />
<circle class="docs-shot-number" cx="688" cy="177" r="18" /><text x="688" y="177" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M694 76 L778 76" marker-end="url(#image-poster-arrow)" />
<circle class="docs-shot-number" cx="694" cy="76" r="18" /><text x="694" y="76" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M995 147 L1002 63" marker-end="url(#image-poster-arrow)" />
<circle class="docs-shot-number" cx="995" cy="147" r="18" /><text x="995" y="147" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Tools: move, zoom, text and masks. 2 — Canvas: the picture with rulers. 3 — Layers: the stack, top layer first. 4 — Blend mode: how the selected layer mixes with the ones below. 5 — Save as PNG: the whole picture as a file.</figcaption>
</figure>

**Tools** – the strip at the left edge: **Move**, **Hand**, **Zoom**, **Text**, the mask tools and **AI Segment** ([The Tools strip](./UI-Layouts.md#the-tools-strip)).

**Canvas** – the Preview shows the picture over a grey checkerboard where it is transparent, with pixel rulers along its edges. Drag a guide out of a ruler; layers snap to it while you move them. **Shift+R** shows or hides the rulers ([Guides](./Preview-Overlays.md#guides)). Scroll to zoom, drag with the middle mouse button to pan, hold **Shift** to snap. Below the canvas, a zoom bar takes the place of the play buttons: zoom out, **Fit**, **1:1** for actual pixels, zoom in and the zoom level ([A picture instead of a film](./Preview-Overlays.md#a-picture-instead-of-a-film)).

At the left are Media, AI Studio and AI Segment; at the right **Layers** and History above Properties, Coloring and Export. In **Layers**, **Blend mode** mixes the selected layer with the ones below, and **Save as PNG** saves the picture. There is no timeline: an image has no time.

## Layers

**Layers** lists every layer of the picture, the top one first. Each row shows whether the layer is visible, a small picture of it (a swatch for a colour layer), its name with the number of masks and effects, and a lock. A locked layer cannot be dragged or deleted.

- **Click** a row to select the layer: Properties and the handles in the canvas follow it. **Shift**, **Ctrl** or **Cmd** adds to the selection.
- **Double-click** the name to rename the layer.
- **Drag** rows to change the order.
- **The arrow** next to the eye opens the layer's masks and effects. Masks show their mode and whether they are inverted; effects show their name. Switch each on or off there, and drag effects to change their order. A click on one opens its tab in Properties.
- From the keyboard: **Enter** or **Space** selects, the left and right arrows close and open a row.

**Blend mode** – how the selected layer mixes with the layers below: **Normal**, or modes such as **Multiply** (darkens, good for shadows and paper textures), **Screen** (lightens, good for light leaks) and **Overlay** (adds contrast). Default Normal.

**Opacity** – how much of the selected layer shows. 0 to 100 %, default 100 %. It follows keyframes like the opacity in Properties.

At the bottom of the panel:

- **Add image layer** – an image or video file from your computer. Dropping files on the panel does the same.
- **Add text layer** – a new text layer, selected so you can edit its text in Properties ([Text clips](./Text-Clips.md)).
- **Add color layer** – a grey layer of one colour; change the colour in Properties. Good for backgrounds and tints.
- **Delete layer** – removes the selected layer.

At the top:

- **New image** – opens the form below. **Back to layers** returns.
- **Save as PNG** – the whole picture at full size, with transparency, as a download.

New layers go above the selected layer and cover the whole picture.

### New image

Shown when nothing is open, or after **New image**.

**Size** – **Full HD 1920 × 1080** (the default), **4K UHD 3840 × 2160**, **Square 1080 × 1080**, **Portrait 4:5 1080 × 1350**, **Story 1080 × 1920**, **Thumbnail 1280 × 720**, **A4 300 dpi 2480 × 3508** or **Custom**. **W** and **H** show the size; type into them for any size, and Size switches to Custom. 1 to 16384 pixels each.

**Background** – **White** (the default), **Black** or **Transparent**. White and Black add a colour layer named Background at the bottom; Transparent adds none.

**Create image** makes the picture. **Open image file…** starts from a picture on your computer, at its size. **Image from current frame** turns the current frame of the open composition into a new image.

## Pictures from your film

In a video composition, **Layers** shows the clip under the playhead on each video track and says **at playhead** in its header; it follows as you scrub. **Image from this frame** in its header renders that frame into a PNG, copies it into the project and opens it as a new image, ready to retouch.

An image is a composition. Opening it from the Media panel switches to the Image workspace. Drag it from the Media panel into a video composition like any other: it plays as a 5-second clip, and in the Video workspace its layers show as clips on a timeline.

## Limits

- No painting yet: no brush, eraser, clone or healing, and no marquee, lasso or magic-wand selection. Masks are drawn shapes; the brush in AI Segment paints a hint for the AI, not pixels.
- No Photoshop (PSD) files, in or out.
- No layer groups.
- With **Medium** switched on in the workspace bar, or in the phone layout, the workspace shows a timeline anyway.

## Technical details

An image is a composition marked as a still, at the size you chose and 5 seconds long; each layer is the first clip of a video track. Undo, saving, export, masks, effects, colour correction and the AI agent's timeline tools work on it unchanged. Inside: [Image Mode internals](./Image-Mode-Internals.md).

Related: [Masks](./Masks.md) · [Effects](./Effects.md) · [Text clips](./Text-Clips.md) · [Export](./Export.md)
