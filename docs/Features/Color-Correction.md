# Color Correction

Color correction changes the light and colour of a clip: brighter faces, a warmer stage, a cooler night, or two cameras that look like one.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Color tab of a stage clip with Primaries chosen: Gain pulled slightly warm, Saturation at 60, and the warmer clip in the Preview](assets/color/color-correction-main.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 546" aria-hidden="true" focusable="false">
<defs><marker id="color-correction-main-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M391 22 L391 40" marker-end="url(#color-correction-main-arrow)" />
<circle class="docs-shot-number" cx="391" cy="22" r="18" /><text x="391" y="22" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M327 212 L327 128" marker-end="url(#color-correction-main-arrow)" />
<circle class="docs-shot-number" cx="327" cy="212" r="18" /><text x="327" y="212" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M270 326 L354 326" marker-end="url(#color-correction-main-arrow)" />
<circle class="docs-shot-number" cx="270" cy="326" r="18" /><text x="270" y="326" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M625 326 L709 326" marker-end="url(#color-correction-main-arrow)" />
<circle class="docs-shot-number" cx="625" cy="326" r="18" /><text x="625" y="326" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M700 437 L700 521" marker-end="url(#color-correction-main-arrow)" />
<circle class="docs-shot-number" cx="700" cy="437" r="18" /><text x="700" y="437" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Color: the tab in Properties. 2 — Primaries. 3 — Lift: the shadows. 4 — Gain: the highlights. 5 — Saturation.</figcaption>
</figure>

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
