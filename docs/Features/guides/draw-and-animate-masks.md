# Draw and animate masks

You cut a performer out of a shot with a soft oval and let the oval follow them across the stage.

## 1. Open the Masks tab

Put the shot on a track above a dark clip or a background, so you see what the mask cuts away. Select the shot and open **Properties** → **Masks**.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The empty Masks tab with its toolbar beside the dancer shot in the Preview](../assets/masks/guide-masks-tab.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 566" aria-hidden="true" focusable="false">
<defs><marker id="guide-masks-tab-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M846 38 L930 38" marker-end="url(#guide-masks-tab-arrow)" />
<circle class="docs-shot-number" cx="846" cy="38" r="18" /><text x="846" y="38" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Masks: the tab with the mask tools.</figcaption>
</figure>

## 2. Draw an oval

Click **Draw Ellipse**, or press **E**, and drag an oval around the performer in the Preview. Outside the oval the clip is now see-through.

<figure class="docs-shot docs-clip">
<video src="../assets/masks/clips/guide-masks-draw-ellipse.mp4" poster="../assets/masks/clips/guide-masks-draw-ellipse.webp" width="1280" height="564" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags an oval around the dancer in the Preview; when it lets go, the dark background shows outside the oval"></video>
<figcaption>Drag an oval around the performer.</figcaption>
</figure>

## 3. Soften the edge

In the **Edge** group, drag **Feather** to about 60 px. A red band in the Preview shows where the soft edge runs, and fades out shortly after you stop.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The dancer inside a soft oval, a red band around the outline shows where the soft edge runs, and the Edge group with Feather at 60 px](../assets/masks/guide-masks-feather.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 566" aria-hidden="true" focusable="false">
<defs><marker id="guide-masks-feather-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M651 318 L735 318" marker-end="url(#guide-masks-feather-arrow)" />
<circle class="docs-shot-number" cx="651" cy="318" r="18" /><text x="651" y="318" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Feather: how soft the edge is.</figcaption>
</figure>

## 4. Pin the shape

Put the playhead where the performer starts to move and click the **Mask Path** diamond. The shape now has a key.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The Edge group of the Ellipse Mask with the Mask Path diamond filled after the click](../assets/masks/guide-masks-path-key.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 1021" aria-hidden="true" focusable="false">
<defs><marker id="guide-masks-path-key-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M23 529 L107 529" marker-end="url(#guide-masks-path-key-arrow)" />
<circle class="docs-shot-number" cx="23" cy="529" r="18" /><text x="23" y="529" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Mask Path: the diamond pins the whole shape at the playhead.</figcaption>
</figure>

## 5. Follow the performer

Move the playhead a second or two further. Drag inside the oval in the Preview to move it back onto the performer. A new key is set by itself. Repeat until the end of the movement, then press **Space**.

<figure class="docs-shot docs-clip">
<video src="../assets/masks/clips/guide-masks-follow.mp4" poster="../assets/masks/clips/guide-masks-follow.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The dancer crosses the stage inside a soft oval; the oval moves with her from the middle to the left, outside it the dark blue background"></video>
<figcaption>Mask Path keys: the oval follows the performer.</figcaption>
</figure>

Each time you drag points, edges or the whole mask, a key is set at the playhead. Feather has its own diamond and is not part of these keys. Change the shape too, if the performer turns or comes closer.

## Change it

| I want to… | Do this |
|---|---|
| keep everything except the oval | click **Invert** (**Alt+I**) |
| draw a free outline | **Pen Tool** (**P**): click points, click the first point to close |
| make one side hard and one side soft | click an edge in the Preview and set **Edge Feather** |
| cut a hole into another mask | add a second mask and choose **Subtract** |
| remove all keys of the shape | right-click the **Mask Path** diamond |
| let the editor follow the performer | [Track a person or object](../Surface-Tracking-Objects.md) and create an animated mask; set its **Mask usage** to **Composite + effect input** to cut the clip |

**Go deeper:** [Masks](../Masks.md) · [Draw and edit masks](../Masks-Drawing.md) · [Mask settings](../Masks-Settings.md) · [Keyframes](../Keyframes.md)
