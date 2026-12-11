# Masks

A mask cuts a clip down to a shape you draw: a rectangle, an ellipse or a free outline. Outside the shape the clip is see-through, so the tracks below show.

Use masks to show only part of a shot, to frame a performer in a soft oval, to cut a window into a picture or to hide something at the edge of the frame. A mask moves, scales and turns with its clip, in 2D and in 3D.

## Try it: a soft oval

<figure class="docs-shot">

<div class="docs-shot-stage">

![The dancer cut to a soft oval over a dark blue background in the Preview, the blue mask outline with its four points, and the Masks tab with its toolbar and the card of the Ellipse Mask](assets/masks/masks-main.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 568" aria-hidden="true" focusable="false">
<defs><marker id="masks-main-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M832 42 L916 42" marker-end="url(#masks-main-arrow)" />
<circle class="docs-shot-number" cx="832" cy="42" r="18" /><text x="832" y="42" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M706 83 L790 83" marker-end="url(#masks-main-arrow)" />
<circle class="docs-shot-number" cx="706" cy="83" r="18" /><text x="706" y="83" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M651 321 L735 321" marker-end="url(#masks-main-arrow)" />
<circle class="docs-shot-number" cx="651" cy="321" r="18" /><text x="651" y="321" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M958 22 L958 106" marker-end="url(#masks-main-arrow)" />
<circle class="docs-shot-number" cx="958" cy="22" r="18" /><text x="958" y="22" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Masks. 2 — Draw Ellipse. 3 — Feather: a soft edge. 4 — Invert.</figcaption>
</figure>

1. Select a video clip on the timeline.
2. Open the **Masks** tab in **Properties**.
3. Click **Draw Ellipse** (or press **E**), then drag an ellipse over the performer in the Preview.
4. Raise **Feather** to about 60 px. The edge gets soft.
5. Click **Invert** (**Alt+I**): now the oval is cut out and the rest stays.

The mask outline shows only while the Masks tab is open.

**Tip:** to animate a mask, click the **Mask Path** diamond, move the playhead and change the shape. Every change of the shape becomes a key.

## What you can do

| I want to… | Go to |
|---|---|
| draw a shape or a free outline | [Draw and edit masks](./Masks-Drawing.md) |
| move points, edges and curves | [Edit in the Preview](./Masks-Drawing.md#edit-in-the-preview) |
| soften the edge | [Feather](./Masks-Settings.md#edge) |
| combine several shapes | [Add, Subtract, Intersect](./Masks-Settings.md#mask) |
| animate the shape | [Animate a mask](./Masks-Settings.md#animate-a-mask) |
| cut out a moving person automatically | [Roto and segmentation](./Roto-And-Segmentation.md) |
| follow an object with a mask | [Track a person or object](./Surface-Tracking-Objects.md) |
| crop the clip at its edges | **Cropping** in the Transform tab ([The Properties panel](./Properties-Panel.md)) |

## Find your way

- [Draw and edit masks](./Masks-Drawing.md): the tools, points, curves, edges and keys.
- [Mask settings](./Masks-Settings.md): every control in the Masks tab, and animation.

**For developers:** [Masks internals](./Masks-Internals.md)
