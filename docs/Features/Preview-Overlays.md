[Back to Preview](./Preview.md)

# Overlays, rulers and guides

The preview draws help over the picture: handles, the 3D grid, rulers, safe areas. The overlay button at the top left decides what you see. None of it is in an export.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The overlay menu open below the overlay button in a 3D edit view: the main switch, the mode, the All on, All off and Reset buttons, and checkboxes for the 3D scene, 3D objects and tools](assets/preview/overlay-menu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 628" aria-hidden="true" focusable="false">
<defs><marker id="preview-overlays-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M40 23 L90 23" marker-end="url(#preview-overlays-arrow)" />
<circle class="docs-shot-number" cx="40" cy="23" r="18" /><text x="40" y="23" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M40 63 L90 63" marker-end="url(#preview-overlays-arrow)" />
<circle class="docs-shot-number" cx="40" cy="63" r="18" /><text x="40" y="63" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M602 97 L532 97" marker-end="url(#preview-overlays-arrow)" />
<circle class="docs-shot-number" cx="602" cy="97" r="18" /><text x="602" y="97" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M602 131 L532 131" marker-end="url(#preview-overlays-arrow)" />
<circle class="docs-shot-number" cx="602" cy="131" r="18" /><text x="602" y="131" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M266 329 L196 329" marker-end="url(#preview-overlays-arrow)" />
<circle class="docs-shot-number" cx="266" cy="329" r="18" /><text x="266" y="329" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>The overlay button (1) and its menu: main switch (2), mode (3), all on, all off and reset (4), and the single overlays (5).</figcaption>
</figure>

- **Click** the button to hide or show all overlays of this preview. Your settings stay as they are. The Edit button, the source menu and the buttons below the picture hide with them.
- **Right-click** it to choose single overlays. On a touch screen, hold it; with the keyboard, focus it and press Arrow Down. Escape or a click outside closes the menu.

**Mode** picks which settings you see. The menu starts with the mode the preview is in, marked **now**, and follows it until you pick another one.

| Mode | Applies |
|---|---|
| **Preview (paused)** | paused, outside Edit mode |
| **Playback** | while playing |
| **Camera navigation** | while you fly the selected camera |
| **3D edit view** | Edit mode with a camera at the playhead |
| **Edit mode** | Edit mode for 2D layers |
| **Masks** | while the Masks tab is open |
| **Text** | Edit mode with a text clip selected |

**Use in Edit mode too** (in Playback, off by default) also applies the Playback settings while you play in Edit mode. While it is off, Edit mode keeps its own overlays during playback.

**All on**, **All off** and **Reset** change the mode you see. **Reset all modes** brings back every default.

### What you can show

The menu lists an overlay only in the modes that can draw it.

**3D Scene** has the grid, the world axes, the world origin, the gizmo and the ring around the orbit target. Grid and axes are on in the edit views. **Upright axis** adds the axis that stands on the grid. Without the gizmo, a click on an object's badge still selects it, but the W, E and R keys do nothing.

**3D Objects** has one switch each for the badges of models, 3D layers, splats, effectors, nulls and lights. **Light shapes** draws the size of point and panel lights in their color, and the direction a panel shines; environment lights have no shape. **Camera**, **Camera frustum** and **View direction** belong to the 3D edit view. **Names** and **Origins** are off by default.

**Layers** has the frames, scale handles, center point and names of 2D layers, the motion path with its handles, and the null handle. The motion path shows in Edit and Text mode; while you type into a text clip it hides. You can still drag a layer when its frame is hidden. Hidden scale handles cannot be grabbed.

**Canvas** has **Action safe** (93 % of the picture), **Title safe** (90 %), **Thirds**, **Center cross** and **Picture border**, all off by default. **Rulers & guides** and **Transparency grid** hide those two in single modes; the main switch for them is under **This Preview**. `Shift+R` brings the rulers back, also in a mode that hides them, as long as overlays are shown. With all overlays off, in a 3D camera view or in the Source Monitor, a short message says why no rulers appear.

**Tools** has masks, color windows, the color reference, tracking, roto, SAM 2, faces, flock guides and the render region. A mask, track or region stays visible while you draw it. Clicks still select in roto and SAM 2 when their colors are hidden.

**Text & Status** has the info text (composition, size, frame rate, timecode; off by default), key hints, statistics and loading progress. Errors always show.

### Where the settings live

The choices per mode are stored in this browser and apply to all previews. They are a habit of yours, not part of a project, so they stay the same in every workspace and project, and Undo does not touch them. The main switch, the rulers and the transparency grid belong to a single preview: one preview can stay clean while the one beside it shows everything.

## Rulers

**Shift+R** or the ruler button below the picture shows rulers along the top and left. They count pixels of your composition and follow zoom. Each preview remembers its own choice.

There are no rulers in the Source Monitor and in a 3D edit view, because there a pixel on the screen is not a pixel of the film.

## Guides

Guides are cyan lines across the picture, as in Photoshop. They belong to the composition: they are saved, they can be undone, and every preview of that composition shows them.

| I want to… | Do this |
|---|---|
| make a horizontal guide | drag down out of the top ruler |
| make a vertical guide | drag right out of the left ruler |
| move one | drag it; with **Shift** it snaps to the edges and the centre |
| remove one | drag it back onto the ruler, or click it and press **Delete** |
| remove all | the **×** in the corner between the rulers |
| nudge one | click it and use the arrow keys: 1 pixel, with **Shift** 10 |

While guides are visible, a layer you drag in Edit mode snaps to them.

## A picture instead of a film

When you edit a single image in [Image mode](./Image-Mode.md), a zoom bar replaces the playback buttons: **Fit**, **1:1** for real pixels, and zoom in and out.

## Technical details

[Overlays](./Preview-Internals.md#overlays-technical-details) · [Rulers and guides](./Preview-Internals.md#rulers-guides-and-still-image-zoom)
