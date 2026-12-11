# Color grading with wheels and scopes

You give a flat stage shot clean blacks, bright faces and a warm tone, check it on the scopes and match the next shot to it.

## 1. Open the Color workspace

Choose **Color** in the workspace bar at the bottom of the editor. The picture is large at the top with **Color Nodes** beside it; **Clips**, **Mini Timeline**, **Color Controls** and **Scopes** sit below.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Color workspace with a flat stage shot in the Preview, three tiles in Clips, the Mini Timeline, Color Controls on Primaries and Scopes on Waveform](../assets/color/grade-workspace.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="grade-workspace-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M509 525 L509 609" marker-end="url(#grade-workspace-arrow)" />
<circle class="docs-shot-number" cx="509" cy="525" r="18" /><text x="509" y="525" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M121 337 L37 337" marker-end="url(#grade-workspace-arrow)" />
<circle class="docs-shot-number" cx="121" cy="337" r="18" /><text x="121" y="337" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M151 476 L67 476" marker-end="url(#grade-workspace-arrow)" />
<circle class="docs-shot-number" cx="151" cy="476" r="18" /><text x="151" y="476" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M419 476 L503 476" marker-end="url(#grade-workspace-arrow)" />
<circle class="docs-shot-number" cx="419" cy="476" r="18" /><text x="419" y="476" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Color in the workspace bar. 2 — Clips: one tile per shot. 3 — Color Controls. 4 — Scopes.</figcaption>
</figure>

## 2. Pick a shot and read it

Click the first tile in **Clips**. The playhead jumps to that shot. In **Scopes**, choose **Waveform**: bottom is black, top is white. A flat shot sits in the middle and touches neither.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Waveform of the flat ungraded stage shot, its trace bunched in the middle of the height](../assets/color/grade-waveform-flat.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 259" aria-hidden="true" focusable="false">
<defs><marker id="grade-waveform-flat-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 160 L106 160" marker-end="url(#grade-waveform-flat-arrow)" />
<circle class="docs-shot-number" cx="22" cy="160" r="18" /><text x="22" y="160" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Waveform: the ungraded shot uses only the middle.</figcaption>
</figure>

## 3. Set black and white

In **Color Controls**, on **Primaries**, drag the ring of the **Lift** wheel down until the darkest parts touch the bottom of the Waveform. Lift moves all tones, so the picture gets darker. Then drag the ring of the **Gain** wheel up until the brightest parts sit just under the top.

<figure class="docs-shot docs-compare" data-after="Lift and Gain">

![Compare: left the flat stage shot with a Waveform bunched in the middle, right the same shot after Lift and Gain with a Waveform from near black to near white](../assets/color/clips/grade-lift-gain-compare.webp)

<figcaption>Before and after Lift and Gain: the picture spans black to white.</figcaption>
</figure>

## 4. Warm it up

Drag **Temp** to about 15. Switch **Scopes** to **Parade**: a white wall or a grey floor should sit at the same height in red, green and blue; warmth lifts red a little above blue.

<figure class="docs-shot">

<div class="docs-shot-stage">

![Primaries with Temp at 15 next to the Parade, the red trace a little higher than the blue](../assets/color/grade-temp-parade.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 276" aria-hidden="true" focusable="false">
<defs><marker id="grade-temp-parade-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M66 22 L66 106" marker-end="url(#grade-temp-parade-arrow)" />
<circle class="docs-shot-number" cx="66" cy="22" r="18" /><text x="66" y="22" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M864 76 L948 76" marker-end="url(#grade-temp-parade-arrow)" />
<circle class="docs-shot-number" cx="864" cy="76" r="18" /><text x="864" y="76" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Temp: warmer or cooler. 2 — Parade: red, green and blue side by side.</figcaption>
</figure>

## 5. Match the next shot

The Color workspace has no full timeline, so switch back to your editing workspace for a moment: right-click the graded shot on the timeline and choose **Set as Color Reference**. Return to **Color** and click the next tile in **Clips**. In **Wipe** mode the Preview shows the reference left of a line and the live shot right of it. Drag the line, or choose **Side by side**, and grade until both halves look alike.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Preview in Wipe mode: the graded dancer shot left of the line, the ungraded opera house shot right of it, the reference bar at the top](../assets/color/grade-wipe.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 459" aria-hidden="true" focusable="false">
<defs><marker id="grade-wipe-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M517 145 L517 61" marker-end="url(#grade-wipe-arrow)" />
<circle class="docs-shot-number" cx="517" cy="145" r="18" /><text x="517" y="145" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M579 145 L579 61" marker-end="url(#grade-wipe-arrow)" />
<circle class="docs-shot-number" cx="579" cy="145" r="18" /><text x="579" y="145" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Wipe: reference and live picture, split by a line. 2 — Side by side.</figcaption>
</figure>

## Change it

| I want to… | Do this |
|---|---|
| give the same look to other shots | right-click the graded shot, **Effects → Copy Color**; select the others, **Effects → Paste Color** |
| grade every shot of one file at once | in **Properties** → **Color**, switch on **All clips of this file** (**Whole camera** in a multicam edit); it shows when two or more clips use the file |
| compare with the ungraded picture | switch off the **Color** card in the **Effects** tab |
| correct only a face | add a correction with an ellipse **Window** in the **Color** card |
| bend the tones freely | **Custom Curves** in Color Controls |
| animate the grade | the diamonds next to the values, see the **Keyframes** panel |

**Go deeper:** [Color Correction](../Color-Correction.md) · [Primaries, exposure and curves](../Color-Controls.md) · [Nodes, versions and windows](../Color-Nodes.md) · [The Color workspace](../Color-Workspace.md)
