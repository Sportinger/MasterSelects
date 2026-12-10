# Color Correction

Color correction changes the light and colour of a clip: brighter faces, a warmer stage, a cooler night, or two cameras that look like one.

<!-- picture pending: kind=editor-shot; shows=the Color tab of a video clip with the Primaries surface, four colour wheels and the graded clip in the Preview; callouts=1 Color, 2 Primaries, 3 Lift, 4 Gain, 5 Saturation; state=a stage clip on the timeline and selected, Properties → Color open, Primaries chosen, Gain pulled slightly warm and Saturation at 60; caption=1 — Color: the tab in Properties. 2 — Primaries. 3 — Lift: the shadows. 4 — Gain: the highlights. 5 — Saturation. -->

Every grade lives on its clip. It moves, trims and saves with the clip, and the export shows exactly what the preview shows.

## Try it: warm up a cold shot

1. Select a video clip on the timeline.
2. Open the **Color** tab in **Properties**.
3. Under **Primaries**, drag the dot in the middle of the **Gain** wheel a little towards orange. The bright parts get warmer.
4. Drag the **Lift** wheel's dot a little towards blue. The shadows get cooler, and the picture gains depth.
5. Raise **Saturation** a bit if the colours look tired.

To compare, switch off the **Color** card in the **Effects** tab: the clip shows without its grade until you switch it on again.

**Tip:** grade one shot, then right-click it on the timeline and choose **Effects → Copy Color**. Select the other shots, right-click one of them and choose **Effects → Paste Color**. Its colour keyframes come along.

## What you can do

| I want to… | Go to |
|---|---|
| brighten, darken, warm up or cool down | [Primaries, exposure and curves](./Color-Controls.md) |
| change colour only inside a shape | [Windows](./Color-Nodes.md#windows) |
| stack several corrections | [Nodes and versions](./Color-Nodes.md) |
| grade every clip of one camera at once | [One look for a whole camera](./Color-Nodes.md#one-look-for-a-whole-camera) |
| try two looks and switch between them | [Versions](./Color-Nodes.md#versions) |
| match a shot to another shot | [Compare with a reference](./Color-Workspace.md#compare-with-a-reference) |
| read brightness and colour exactly | [Scopes](./Color-Workspace.md#scopes) |
| grade on a big screen with all tools at once | [The Color workspace](./Color-Workspace.md) |

## Find your way

The same grade shows in three places: the **Color** tab in Properties, the **Color** card in the **Effects** tab, and the **Color** workspace. Effects above the card see the picture before the grade, effects below it after.

| I want to… | Page |
|---|---|
| know what a wheel or slider does | [Primaries, exposure and curves](./Color-Controls.md) |
| work with corrections, versions and windows | [Nodes, versions and windows](./Color-Nodes.md) |
| grade with preview, clips and scopes side by side | [The Color workspace](./Color-Workspace.md) |

The grade can also be keyframed ([Keyframes](./Keyframes.md)) and driven by a MIDI controller or by nodes ([Parameter sources](./Node-Parameter-Sources.md)). The colour effects (Levels, Hue Shift and more) are separate tools: [Color effects](./Effects-Color.md).

**For developers:** [Color grading internals](./Color-Internals.md)
