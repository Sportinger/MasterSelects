# Primaries, exposure and curves

The controls of the **Color** tab, from top to bottom. First steps: [Color Correction](./Color-Correction.md).

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Color tab from the top: the Correction node row, the row of colour tools and the Primaries surface with its top row, four wheels and bottom row](assets/color/color-controls-top.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 673" aria-hidden="true" focusable="false">
<defs><marker id="color-controls-top-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M23 76 L107 76" marker-end="url(#color-controls-top-arrow)" />
<circle class="docs-shot-number" cx="23" cy="76" r="18" /><text x="23" y="76" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M133 220 L133 136" marker-end="url(#color-controls-top-arrow)" />
<circle class="docs-shot-number" cx="133" cy="220" r="18" /><text x="133" y="220" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M189 220 L189 136" marker-end="url(#color-controls-top-arrow)" />
<circle class="docs-shot-number" cx="189" cy="220" r="18" /><text x="189" y="220" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M355 220 L355 136" marker-end="url(#color-controls-top-arrow)" />
<circle class="docs-shot-number" cx="355" cy="220" r="18" /><text x="355" y="220" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M989 220 L989 136" marker-end="url(#color-controls-top-arrow)" />
<circle class="docs-shot-number" cx="989" cy="220" r="18" /><text x="989" y="220" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Correction node. 2 — Primaries. 3 — Exposure. 4 — Custom Curves. 5 — Scopes.</figcaption>
</figure>

The tab shows the selected clip. In the **Color** workspace the **Color Controls** panel shows the same controls for the clip you select there ([The Color workspace](./Color-Workspace.md)).

## Options

### The top of the tab

Some rows appear only when they matter.

**Whole camera** – shows on a video clip whose file is used by at least two clips. Switch it on and every clip of that file follows this clip's look. Outside a multicam edit it reads **All clips of this file**. Off by default. More: [One look for a whole camera](./Color-Nodes.md#one-look-for-a-whole-camera).

**Superwhites** – a switch for MXF camera files whose highlights lie above normal white. This part is built, but not switched on yet on masterselects.com.

**Group** – shows on an adjustment layer that shares its grade with other adjustment layers of the same label colour on the same track. It tells you how many share it. Use a layer on another track to grade one clip alone.

**Correction node** – which correction the controls below change, when the clip has several ([Nodes and versions](./Color-Nodes.md)). The list is greyed while there is only one.

**Primaries**, **Exposure** and **Custom Curves** – the row of tool icons picks which controls the panel shows. The other icons in the row are greyed and cannot be used. At the right end, **Keyframes** opens the colour keyframes of the clip and **Scopes** opens the scopes ([Scopes](./Color-Workspace.md#scopes)).

### Primaries

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Primaries surface: Temp, Tint, Contrast and Pivot on top, the wheels Lift, Gamma, Gain and Offset with their numbers and luminance sliders, the dot of Gain off centre towards orange, and the bottom row](assets/color/color-controls-primaries.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 719" aria-hidden="true" focusable="false">
<defs><marker id="color-controls-primaries-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M167 22 L167 106" marker-end="url(#color-controls-primaries-arrow)" />
<circle class="docs-shot-number" cx="167" cy="22" r="18" /><text x="167" y="22" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M23 385 L107 385" marker-end="url(#color-controls-primaries-arrow)" />
<circle class="docs-shot-number" cx="23" cy="385" r="18" /><text x="23" y="385" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M266 385 L350 385" marker-end="url(#color-controls-primaries-arrow)" />
<circle class="docs-shot-number" cx="266" cy="385" r="18" /><text x="266" y="385" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M509 385 L593 385" marker-end="url(#color-controls-primaries-arrow)" />
<circle class="docs-shot-number" cx="509" cy="385" r="18" /><text x="509" y="385" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M753 385 L837 385" marker-end="url(#color-controls-primaries-arrow)" />
<circle class="docs-shot-number" cx="753" cy="385" r="18" /><text x="753" y="385" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Temp. 2 — Lift: shadows. 3 — Gamma: mid tones. 4 — Gain: highlights. 5 — Offset: everything at once.</figcaption>
</figure>

Four colour wheels in the middle, single values above and below. Every number can be dragged sideways, typed in or reset with a double-click.

**Temp** – warmer or cooler. Positive values add orange, negative values add blue. Around 10–20 is a clear but natural shift. −100 to 100, default 0.

**Tint** – green or magenta. Positive values add green, negative values magenta. −10 to −20 takes away the green cast of some stage lights. −100 to 100, default 0.

**Contrast** – spreads the tones apart around **Pivot**: above 1 darker shadows and brighter highlights, below 1 a flatter picture. 1.1–1.3 gives a gentle punch. 0 to 3, default 1.

**Pivot** – the brightness that **Contrast** leaves alone. Lower it to keep dark scenes from going black. 0 to 1, default 0.5.

**Mid/Detail** – shown greyed; it cannot be used.

**Lift**, **Gamma**, **Gain** and **Offset** – the four wheels have the same parts. Drag the dot in the wheel towards a colour to tint; drag the ring around the wheel, or the slider below it, to make the picture brighter or darker. The numbers below show the brightness (**Y**) and the three colour channels (**R**, **G**, **B**); Offset shows only R, G and B. The diamond in the wheel's title sets keyframes for all four values at once; each number also has its own diamond. The two round buttons in the title, or a double-click in the wheel, bring the wheel back to neutral.

**Lift** – adds to or takes from every tone by the same amount. That changes the dark parts most, relative to their brightness, so use it for the shadows: 0.02–0.05 opens them up, a negative value deepens blacks, its dot towards blue gives cool shadows. It works like Offset with a larger range. −0.5 to 0.5 per channel, default 0.

**Gamma** – the mid tones, where faces usually sit. Black and full white stay where they are. 0.1–0.2 brightens faces noticeably. The wheel shows 0 for unchanged; −1.14 to 1, default 0.

**Gain** – the bright parts. It multiplies the picture, so black stays black. 1.1–1.2 lifts dull highlights; pull its dot towards orange for warm highlights. 0 to 8, default 1.

**Offset** – moves all tones together, dark and bright alike. A step of 1–3 is enough for an overall colour balance. The wheel shows 25 for unchanged; 0 to 50, default 25.

**Color Boost** – adds saturation to the dull colours and leaves already strong ones alone, so skin does not go orange. 20–40 freshens a flat picture. −100 to 100, default 0.

**Shadows** – brightens or darkens the dark tones below mid grey. Black itself and the bright half stay as they are, and colours keep their hue. 20–40 opens up a dark stage. −100 to 100, default 0.

**Highlights** – lower it to bring back bright areas: at −100 even overexposed parts stay below white. Raise it to stretch the bright range. Colours keep their hue. −100 to 100, default 0.

**Saturation** – how colourful the whole picture is. 0 is black and white, 50 unchanged, 150 very strong. 0 to 150, default 50.

**Hue** – turns every colour around the colour circle: red goes towards yellow or magenta. Small steps help against a wrong cast; big steps make unreal colours. 0 to 100, default 50 (unchanged).

**Lum Mix** – shown greyed; it cannot be used.

### Exposure

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Exposure surface with Exposure at 0.5, Black Point and White Point, each with its keyframe diamond](assets/color/color-controls-exposure.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 245" aria-hidden="true" focusable="false">
<defs><marker id="color-controls-exposure-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M74 223 L74 139" marker-end="url(#color-controls-exposure-arrow)" />
<circle class="docs-shot-number" cx="74" cy="223" r="18" /><text x="74" y="223" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M420 223 L420 139" marker-end="url(#color-controls-exposure-arrow)" />
<circle class="docs-shot-number" cx="420" cy="223" r="18" /><text x="420" y="223" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M759 223 L759 139" marker-end="url(#color-controls-exposure-arrow)" />
<circle class="docs-shot-number" cx="759" cy="223" r="18" /><text x="759" y="223" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Exposure. 2 — Black Point. 3 — White Point.</figcaption>
</figure>

Click the sun in the tool row. Three values, each with its own keyframe diamond.

**Exposure** – brighter or darker in stops, like the aperture of a camera: +1 doubles the light, −1 halves it. −4 to 4, default 0.

**Black Point** – the level that becomes pure black. Raise it to crush grey, washed-out blacks back to black. 0 to 50, default 0.

**White Point** – the level that becomes pure white. Lower it to make a dull picture reach full white. 50 to 100, default 100.

### Custom Curves

<figure class="docs-shot">

<div class="docs-shot-stage">

![Custom Curves with the Y channel: a soft S curve of four points, the upper middle point selected and its Input and Output numbers on the right](assets/color/color-controls-curves.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 738" aria-hidden="true" focusable="false">
<defs><marker id="color-controls-curves-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M739 119 L823 119" marker-end="url(#color-controls-curves-arrow)" />
<circle class="docs-shot-number" cx="739" cy="119" r="18" /><text x="739" y="119" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M943 23 L943 107" marker-end="url(#color-controls-curves-arrow)" />
<circle class="docs-shot-number" cx="943" cy="23" r="18" /><text x="943" y="23" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M981 23 L981 107" marker-end="url(#color-controls-curves-arrow)" />
<circle class="docs-shot-number" cx="981" cy="23" r="18" /><text x="981" y="23" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M816 183 L900 183" marker-end="url(#color-controls-curves-arrow)" />
<circle class="docs-shot-number" cx="816" cy="183" r="18" /><text x="816" y="183" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Y and the colour channels. 2 — + adds a point. 3 — Reset. 4 — Input and Output of the selected point.</figcaption>
</figure>

A curve maps every input brightness to an output brightness. Bend it up to brighten that range, down to darken it. A soft S curve gives contrast without clipping.

**Y**, **R**, **G**, **B** – which curve you edit: brightness, or the red, green or blue channel. Raising the middle of **B** makes the mid tones bluer.

**+** – adds a point in the largest gap of the curve. Drag points to shape the curve; their handles make it smoother or sharper.

**Reset** – makes the chosen curve straight again.

**Input** and **Output** – the position of the selected point, 0 to 100.

The curves belong to the correction chosen under **Correction node**.

## Limits

- A clip renders at most eight corrections.
- The grade works in the normal range from black to white: what is clipped to white stays white.
- The grade of a clip changes only that clip. To grade several clips at once, grade an adjustment layer above them, use **Whole camera** or copy the colour.

## Technical details

The Color tab shows some values on a different scale than the stored grade: Temp, Tint, Color Boost, Shadows and Highlights are shown ×100, Saturation ×50, Hue as 0–100 for −180° to 180°, Offset as 25 ± 100 × the value, Gamma as (value − 1) × 1.27. The **Color** card in the Effects tab and the AI tools use the stored values (Saturation 1 is unchanged). Undo takes back one whole drag, reset or curve change at a time. More: [Color grading internals](./Color-Internals.md).
