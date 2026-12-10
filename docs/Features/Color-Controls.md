# Primaries, exposure and curves

The controls of the **Color** tab, from top to bottom. First steps: [Color Correction](./Color-Correction.md).

<!-- picture pending: kind=editor-shot; shows=the Color tab of a video clip from the top: the Correction node row, the row of colour tools and the Primaries surface with its top row, four wheels and bottom row; callouts=1 Correction node, 2 Primaries, 3 Exposure, 4 Custom Curves, 5 Scopes; state=a stage clip selected, Properties → Color open, Primaries chosen, grade neutral; caption=1 — Correction node. 2 — Primaries. 3 — Exposure. 4 — Custom Curves. 5 — Scopes. -->

The tab shows the selected clip. In the **Color** workspace the **Color Controls** panel shows the same controls for the clip you select there ([The Color workspace](./Color-Workspace.md)).

## Options

### The top of the tab

Some rows appear only when they matter.

**Whole camera** – shows on a video clip whose file is used by at least two clips. Switch it on and every clip of that file follows this clip's look. Outside a multicam edit it reads **All clips of this file**. Off by default. More: [One look for a whole camera](./Color-Nodes.md#one-look-for-a-whole-camera).

**Superwhites** – shows on MXF camera files (AVC-Intra, AVC Long GOP, DNxHD and MPEG-2). Bright faces under a spot often carry detail above normal white, and the normal reading cuts it off. Switch it on and the whole file is read in full range, so the grade can bring that detail back; then set black and highlights in the grade. It applies to every clip of the file and to the export. Off by default.

**Group** – shows on an adjustment layer that shares its grade with other adjustment layers of the same label colour on the same track. It tells you how many share it. Use a layer on another track to grade one clip alone.

**Correction node** – which correction the controls below change, when the clip has several ([Nodes and versions](./Color-Nodes.md)). The list is greyed while there is only one.

**The tool row** picks what the panel shows: **Primaries**, **Exposure** or **Custom Curves**. The other tools in the row are greyed out and have no function yet. At the right end, **Keyframes** opens the colour keyframes of the clip and **Scopes** opens the scopes ([Scopes](./Color-Workspace.md#scopes)).

### Primaries

<!-- picture pending: kind=editor-shot; shows=the Primaries surface: top row, the four wheels Lift, Gamma, Gain and Offset with their numbers and luminance sliders, bottom row; callouts=1 Temp, 2 Lift, 3 Gamma, 4 Gain, 5 Offset; state=a stage clip selected, Properties → Color → Primaries, Gain pulled slightly towards orange so a dot sits off centre; caption=1 — Temp. 2 — Lift: shadows. 3 — Gamma: mid tones. 4 — Gain: highlights. 5 — Offset: everything at once. -->

Four colour wheels in the middle, single values above and below. Every number can be dragged sideways, typed in or reset with a double-click.

**Temp** – warmer or cooler. Positive values add orange, negative values add blue. Around 10–20 is a clear but natural shift. −100 to 100, default 0.

**Tint** – green or magenta. Positive values add green, negative values magenta. Use it against the green cast of some stage lights. −100 to 100, default 0.

**Contrast** – spreads the tones apart around **Pivot**: above 1 darker shadows and brighter highlights, below 1 a flatter picture. 1.1–1.3 gives a gentle punch. 0 to 3, default 1.

**Pivot** – the brightness that **Contrast** leaves alone. Lower it to keep dark scenes from going black. 0 to 1, default 0.5.

**Mid/Detail** – shown, but it has no function yet.

**The four wheels** each have the same parts. Drag the dot in the wheel towards a colour to tint that range; drag the ring around the wheel, or the slider below it, to make the range brighter or darker. The numbers below show the brightness (**Y**) and the three colour channels (**R**, **G**, **B**). The diamond in the wheel's title sets keyframes for all four values at once; each number also has its own diamond. The two round buttons in the title, or a double-click in the wheel, bring the wheel back to neutral.

**Lift** – the dark parts of the picture. Raise it to open up shadows, lower it for deeper blacks; pull its dot towards blue for cool shadows. It shifts the whole picture a little, most visible in the darks. −0.5 to 0.5 per channel, default 0.

**Gamma** – the mid tones, where faces usually sit. Black stays black and the brightest parts move least. The wheel shows 0 for unchanged; −1.14 to 1, default 0.

**Gain** – the bright parts. It multiplies the picture, so black stays black. Pull its dot towards orange for warm highlights. 0 to 8, default 1.

**Offset** – moves all tones together, dark and bright alike. Good for a quick overall colour balance. The wheel shows 25 for unchanged; 0 to 50, default 25.

**Color Boost** – adds saturation to the dull colours and leaves already strong ones alone, so skin does not go orange. −100 to 100, default 0.

**Shadows** – brightens or darkens the dark tones below mid grey. Black itself and the bright half stay as they are, and colours keep their hue. −100 to 100, default 0.

**Highlights** – lower it to bring back bright areas: at −100 even overexposed parts stay below white. Raise it to stretch the bright range. Colours keep their hue. −100 to 100, default 0.

**Saturation** – how colourful the whole picture is. 0 is black and white, 50 unchanged, 150 very strong. 0 to 150, default 50.

**Hue** – turns every colour around the colour circle: red goes towards yellow or magenta. Small steps help against a wrong cast; big steps make unreal colours. 0 to 100, default 50 (unchanged).

**Lum Mix** – shown, but it has no function yet.

### Exposure

<!-- picture pending: kind=editor-shot; shows=the Exposure surface with Exposure, Black Point and White Point and their keyframe diamonds; callouts=1 Exposure, 2 Black Point, 3 White Point; state=a stage clip selected, Properties → Color → Exposure, Exposure at 0.5; caption=1 — Exposure. 2 — Black Point. 3 — White Point. -->

Click the sun in the tool row. Three values, each with its own keyframe diamond.

**Exposure** – brighter or darker in stops, like the aperture of a camera: +1 doubles the light, −1 halves it. −4 to 4, default 0.

**Black Point** – the level that becomes pure black. Raise it to crush grey, washed-out blacks back to black. 0 to 50, default 0.

**White Point** – the level that becomes pure white. Lower it to make a dull picture reach full white. 50 to 100, default 100.

### Custom Curves

<!-- picture pending: kind=editor-shot; shows=the Custom Curves surface with the Y channel chosen, a gentle S curve of four points, one point selected and its Input and Output numbers on the right; callouts=1 Y, 2 +, 3 Reset, 4 Input; state=a stage clip selected, Properties → Color → Custom Curves, Y curve bent into a soft S, the upper middle point selected; caption=1 — Y and the colour channels. 2 — + adds a point. 3 — Reset. 4 — Input and Output of the selected point. -->

A curve maps every input brightness to an output brightness. Bend it up to brighten that range, down to darken it. A soft S curve gives contrast without clipping.

**Y**, **R**, **G**, **B** – which curve you edit: brightness, or the red, green or blue channel. Raising the middle of **B** makes the mid tones bluer.

**+** – adds a point in the largest gap of the curve. Drag points to shape the curve; their handles make it smoother or sharper.

**Reset** – makes the chosen curve straight again.

**Input** and **Output** – the position of the selected point, 0 to 100.

The curves belong to the correction chosen under **Correction node**.

## Limits

- A clip renders at most eight corrections.
- The grade works in the normal 0–1 range: what is clipped to white after the grade stays white. For camera highlights above white, use **Superwhites**.
- The grade of a clip changes only that clip. To grade several clips at once, grade an adjustment layer above them, use **Whole camera** or copy the colour.
- Undo takes back one whole drag, reset or curve change at a time.

## Technical details

The Color tab shows some values on a different scale than the stored grade: Temp, Tint, Color Boost, Shadows and Highlights are shown ×100, Saturation ×50, Hue as 0–100 for −180° to 180°, Offset as 25 ± 100 × the value, Gamma as (value − 1) × 1.27. The **Color** card in the Effects tab and the AI tools use the stored values (Saturation 1 is unchanged). More: [Color grading internals](./Color-Internals.md).
