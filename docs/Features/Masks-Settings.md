# Mask settings

Every control of the **Masks** tab in **Properties**, from top to bottom. First steps: [Masks](./Masks.md). Drawing and editing in the Preview: [Draw and edit masks](./Masks-Drawing.md).

## Options

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Masks tab with an Ellipse Mask and a Rectangle Mask in the list and the card of the active Ellipse Mask: header buttons, Add, Subtract and Intersect, Mask usage, Rotation and the Edge group with Mask Path and Feather](assets/masks/masks-settings.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 1008" aria-hidden="true" focusable="false">
<defs><marker id="masks-settings-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M394 985 L394 901" marker-end="url(#masks-settings-arrow)" />
<circle class="docs-shot-number" cx="394" cy="985" r="18" /><text x="394" y="985" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M79 283 L163 283" marker-end="url(#masks-settings-arrow)" />
<circle class="docs-shot-number" cx="79" cy="283" r="18" /><text x="79" y="283" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M28 339 L112 339" marker-end="url(#masks-settings-arrow)" />
<circle class="docs-shot-number" cx="28" cy="339" r="18" /><text x="28" y="339" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M22 553 L106 553" marker-end="url(#masks-settings-arrow)" />
<circle class="docs-shot-number" cx="22" cy="553" r="18" /><text x="22" y="553" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M22 509 L106 509" marker-end="url(#masks-settings-arrow)" />
<circle class="docs-shot-number" cx="22" cy="509" r="18" /><text x="22" y="509" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Edit mask path in the mask list. 2 — Add: how the mask combines. 3 — Mask usage. 4 — Feather. 5 — Mask Path: the keyframe of the whole shape.</figcaption>
</figure>

### Toolbar

The drawing tools are described in [Draw a mask](./Masks-Drawing.md#draw-a-mask).

**Copy active mask** and **Paste mask to selected clip** – copy one mask, with all its keys, to another clip. The keys keep their time from the clip's start.

**Exit mask mode** – stops drawing; the masks stay. While a mask is selected, the tab goes straight back to editing its points.

### The mask list

One row per mask, at the bottom of the tab. Click a row to make that mask the active one; the card above shows its settings.

The row shows the mask's name; double-click it to rename the mask. The arrow at the left, **Expand mask**, opens the mask's settings in the row.

**Mask outline color** – the small square: the colour of the outline in the Preview. Click it, or right-click the row, for six colours and a custom one. Different colours tell several masks apart.

**Disable mask render** – the power button. Off, the mask stays but cuts nothing.

**Show mask outline** – the eye. It only hides the outline in the Preview; the mask still cuts.

**Edit mask path** – makes the mask active and switches to editing its points.

**Move mask up** and **Move mask down** – the order matters for **Add**, **Subtract** and **Intersect**: masks are combined from top to bottom.

**Delete mask** – removes the mask and its keys.

### Mask

The card of the active mask starts with its name and a line such as "Closed path / 4 vertices / 1 selected".

**Disable render**, **Toggle outline** and **Invert** – the buttons at the top right. **Disable render** switches the mask off without deleting it, **Toggle outline** hides its outline in the Preview, as in the list. **Invert** (**Alt+I**) keeps the outside instead of the inside. **Close Path** (**Enter**) closes an open outline of at least three points.

**Corner vertex**, **Linked bezier handles**, **Split bezier handles** – show while points are selected: the handle type of those points, a sharp corner, a smooth curve whose two handles move together, or two handles that move freely. **Cycle handle mode**, the pen icon, steps through them (**B**).

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 600 170" role="img" aria-labelledby="mask-modes-title">
<title id="mask-modes-title">Two overlapping circles A and B, combined three ways. Add keeps both circles. Subtract keeps A without the part where B lies. Intersect keeps only the part where both overlap.</title>
<defs><clipPath id="mask-modes-clip-a"><circle cx="460" cy="70" r="45" /></clipPath></defs>
<rect class="docs-diagram-lane" x="0" y="0" width="600" height="140" rx="4" />
<circle class="docs-diagram-clip--alt" cx="65" cy="70" r="45" />
<circle class="docs-diagram-clip--alt" cx="125" cy="70" r="45" />
<circle class="docs-diagram-clip--alt" cx="260" cy="70" r="45" />
<circle class="docs-diagram-lane" cx="320" cy="70" r="45" />
<circle cx="460" cy="70" r="45" fill="none" stroke="currentColor" stroke-dasharray="4 4" />
<circle cx="520" cy="70" r="45" fill="none" stroke="currentColor" stroke-dasharray="4 4" />
<circle class="docs-diagram-clip--alt" cx="520" cy="70" r="45" clip-path="url(#mask-modes-clip-a)" />
<text x="45" y="75">A</text><text x="135" y="75">B</text>
<text x="240" y="75">A</text><text x="330" y="75">B</text>
<text x="430" y="75">A</text><text x="545" y="75">B</text>
<text x="70" y="162">Add</text>
<text x="255" y="162">Subtract</text>
<text x="455" y="162">Intersect</text>
</svg>
<figcaption>Mask A on top, mask B below it, with B set to Add, Subtract or Intersect. Filled: what stays visible.</figcaption>
</figure>

**Add**, **Subtract**, **Intersect** – how this mask combines with the masks above it in the list. **Add** shows its shape in addition, **Subtract** cuts its shape away, **Intersect** keeps only where it overlaps the masks above. A single Subtract mask cuts a hole into the full picture. Default **Add**.

**Mask usage** – **Composite + effect input** cuts the clip and is the default. **Effect input only** leaves the clip whole and keeps the mask only for effects that ask for a mask, such as the protection mask of [Slit Scan](./effects/slit-scan.md#protection-mask).

### Transform

**Rotation** – turns the whole mask around its middle, without moving its points one by one. Can be keyframed. −3600° to 3600°, default 0°.

### Edge

**Mask Path** – the keyframe diamond for the whole shape: all points, curves and whether it is closed, in one key. Right-click it to switch keys for the shape off. See [Animate a mask](#animate-a-mask).

**Feather** – how soft the edge is. 10–30 px takes the hardness off, 100 px and more gives a wide glow-like fade. The softness spreads evenly inside and outside the outline. 0 to 500 px, default 0.

<figure class="docs-shot docs-clip">
<video src="assets/masks/clips/masks-feather-sweep.mp4" poster="assets/masks/clips/masks-feather-sweep.webp" width="1280" height="564" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the Feather of an ellipse mask around the dancer goes from 0 to 200 px and back; the edge of the oval softens, the red feather guide shows how far it reaches and the Feather value in the Masks tab counts along"></video>
<figcaption>Feather from 0 to 200 px.</figcaption>
</figure>

**Edge Feather** – shows when exactly one edge is selected in the Preview: a softness for this edge alone, for example a hard bottom and a soft top. 0 to 500 px, default 0.

**Feather offset** – moves the edge inward (negative) or outward (positive) without moving the points. It works even without feather. −500 to 500 px on the slider, typed up to ±10,000 px, default 0.

**Feather balance** – shifts the soft edge inward or outward while its fully clear and fully solid ends stay. At −100 % the half-clear middle of the fade moves inward, at 100 % outward. −100 % to 100 %, default 0 %.

**Feather guide** – while you change a feather, a red band in the Preview shows where the fade runs: strong red at its inner end, fading out at the outer end. It fades out shortly after you stop. On by default.

**Quality** – how finely a soft edge is computed. Lower values are faster while you work, higher ones keep more detail in the edge. It works in three steps: up to 33, up to 66 and above. 1 to 100, default 50.

**Feather**, **Edge Feather**, **Quality** and **Rotation** can also be moved by a MIDI controller: right-click the name and choose **Learn MIDI**. This needs a browser with Web MIDI, such as Chrome or Edge.

## Animate a mask

1. Put the playhead where the shape should start and click the **Mask Path** diamond.
2. Move the playhead and change the shape: drag points, edges or the whole mask. A new key is set for every change.

Once the shape has a key, every edit of the points makes a key at the playhead, also nudging with the arrow keys and scaling with the dashed box. Without keys, dragging the whole mask only moves it.

Two keys may have a different number of points: the shape grows the extra points out of the curve, or folds them back into it. Whether the outline is open or closed switches at the second key.

Feather, Feather offset, Feather balance, Edge Feather, Quality and Rotation have their own diamonds. Copying a mask copies all its keys; deleting a mask deletes them.

## Limits

- **Opacity** of a mask is not offered: use the clip's opacity in the Transform tab.
- Morphing between keys with different point counts is a best guess; check it frame by frame.
- An effect that uses a deleted mask continues without it.

## Technical details

Masks are saved with the project, with all keys, and the export renders them at full size. More: [Masks internals](./Masks-Internals.md).
