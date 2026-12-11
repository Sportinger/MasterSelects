# The Color workspace

A layout for grading: the picture large, the clips in a row, the controls and scopes below. Choose **Color** in the workspace bar at the bottom of the editor. First steps: [Color Correction](./Color-Correction.md).

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Color workspace: Preview and Color Nodes at the top, five clip tiles in Clips, the Mini Timeline with two video tracks, Color Controls on Primaries and Scopes on Parade](assets/color/color-workspace.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="color-workspace-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M121 337 L37 337" marker-end="url(#color-workspace-arrow)" />
<circle class="docs-shot-number" cx="121" cy="337" r="18" /><text x="121" y="337" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M147 424 L63 424" marker-end="url(#color-workspace-arrow)" />
<circle class="docs-shot-number" cx="147" cy="424" r="18" /><text x="147" y="424" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M541 52 L625 52" marker-end="url(#color-workspace-arrow)" />
<circle class="docs-shot-number" cx="541" cy="52" r="18" /><text x="541" y="52" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M151 476 L67 476" marker-end="url(#color-workspace-arrow)" />
<circle class="docs-shot-number" cx="151" cy="476" r="18" /><text x="151" y="476" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M419 476 L503 476" marker-end="url(#color-workspace-arrow)" />
<circle class="docs-shot-number" cx="419" cy="476" r="18" /><text x="419" y="476" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Clips: one tile per clip. 2 — Mini Timeline. 3 — Color Nodes. 4 — Color Controls. 5 — Scopes.</figcaption>
</figure>

Everything here edits the same grade as the **Color** tab and the **Color** card in Properties. Switching between workspaces does not stop playback.

## The panel bar

The row of icons under the main toolbar opens and closes panels. The project name sits in the middle.

**Media** – the Media panel, left of the Preview.

**Clips** – the clip strip ([Clips](#clips)).

**Mini Timeline** – a small timeline below the clips.

**Color Nodes** – the colour graph of the selected clip ([The graph](./Color-Nodes.md#the-graph)).

**Properties: Effects** – the Properties panel, open on the Effects tab with the **Color** card.

**LUTs** and **Export** are greyed and cannot be used.

The Preview always stays open. Panels opened from the bar share the upper row with it.

## Clips

One tile per video clip of the composition, in timeline order, with its number, track, picture and file type. A graded clip shows its picture with the grade and a coloured number. Click a tile to select the clip and jump the playhead to its start.

Right-click a tile for its menu. It selects the clip without moving the playhead.

**Local Versions** – lists the clip's versions; choose one to show it, or **Create New Version**. When the clip follows a camera grade, the menu reads **Remote Versions** and lists the camera's versions ([Versions](./Color-Nodes.md#versions)).

**Delete Unused Versions** – keeps only the version shown.

**Markers** – adds a timeline marker at the playhead, in the colour you choose.

**Label Color** – the colour label of the clip's file. It changes every clip of that file.

**Copy Remote Grades to Local** and **Copy Local Grades to Remote** – copy the look between the camera grade and the clip's own grade.

**Use Local Grades** and **Use Remote Grades** – whether this clip uses its own grade or the grade of its camera ([One look for a whole camera](./Color-Nodes.md#one-look-for-a-whole-camera)).

**Display Color Nodes** opens the graph, **View Clip Details** the clip's properties, **Find in Media** shows its file in the Media panel. The proxy entry makes, remakes or retries the clip's [proxy](./Proxy-System.md). **Update All Thumbnails** renews the pictures of every file in the strip.

## Mini Timeline

The video tracks as thin bars, labelled V1, V2 and so on, with a time ruler but without clip names or pictures, so the whole edit fits in a few lines. Drag its playhead to move through the edit; click a bar to select its clip and jump to its start. It grows by one row for every video track, so no track is hidden.

## Color Controls

**Color Controls** – the wheels, exposure and curves of the selected clip, as in the Color tab: [Primaries, exposure and curves](./Color-Controls.md). Open it more than once to see, say, Primaries and Custom Curves side by side. In a narrow panel the wheels stack in two columns, then in one.

## Scopes

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Scopes panel showing Parade of a warm stage shot, with the Scope type list open: Parade, Waveform, Vectorscope, Histogram](assets/color/scopes-type-list.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 261" aria-hidden="true" focusable="false">
<defs><marker id="scopes-type-list-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M814 45 L898 45" marker-end="url(#scopes-type-list-arrow)" />
<circle class="docs-shot-number" cx="814" cy="45" r="18" /><text x="814" y="45" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M23 160 L107 160" marker-end="url(#scopes-type-list-arrow)" />
<circle class="docs-shot-number" cx="23" cy="160" r="18" /><text x="23" y="160" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Scope type. 2 — Parade: red, green and blue side by side.</figcaption>
</figure>

Scopes measure the finished picture, with every grade and effect, so you can trust them more than your screen.

**Scope type** – the list in the panel's header:

- **Parade** shows red, green and blue side by side, from black at the bottom to white at the top (0 to 1023). Use it to balance colours: a neutral grey sits at the same height in all three.
- **Waveform** shows the brightness of every column of the picture. Nothing should press against the top or bottom unless you want it clipped.
- **Vectorscope** shows how strong and which colours are in the picture. Skin tones gather along one line.
- **Histogram** shows how many pixels have each brightness.

**RGB**, **R**, **G**, **B**, **Y** – for **Waveform** and **Histogram**: all channels, one channel or brightness only.

The **Scopes** button in Color Controls brings this panel to the front, the **Keyframes** button the **Keyframes** panel with the colour keyframes of the clip.

## Compare with a reference

To match one shot to another, keep a still of the good one beside the live picture.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Preview in Wipe mode: the dancer reference left of the line, the opera house shot right of it, and the reference bar with Wipe, Side by side, the swap button, Hide and ×](assets/color/color-reference-wipe.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 571" aria-hidden="true" focusable="false">
<defs><marker id="color-reference-wipe-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M522 132 L522 48" marker-end="url(#color-reference-wipe-arrow)" />
<circle class="docs-shot-number" cx="522" cy="132" r="18" /><text x="522" y="132" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M617 132 L617 48" marker-end="url(#color-reference-wipe-arrow)" />
<circle class="docs-shot-number" cx="617" cy="132" r="18" /><text x="617" y="132" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M699 132 L699 48" marker-end="url(#color-reference-wipe-arrow)" />
<circle class="docs-shot-number" cx="699" cy="132" r="18" /><text x="699" y="132" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M752 132 L752 48" marker-end="url(#color-reference-wipe-arrow)" />
<circle class="docs-shot-number" cx="752" cy="132" r="18" /><text x="752" y="132" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M803 132 L803 48" marker-end="url(#color-reference-wipe-arrow)" />
<circle class="docs-shot-number" cx="803" cy="132" r="18" /><text x="803" y="132" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Wipe: drag the line. 2 — Side by side. 3 — ⇄ swaps the sides. 4 — Hide. 5 — × removes the reference.</figcaption>
</figure>

1. Right-click the shot you want to match on the timeline and choose **Set as Color Reference**. The editor keeps a still of it with all grades and effects: at the playhead when the playhead is inside the clip, otherwise from its middle.
2. Go to the shot you are grading. The Preview shows both.

**Wipe** – the reference left of a line, the live picture right. Drag the line, or move it with the arrow keys.

**Side by side** – the live picture in one half, the reference in the other.

**⇄** – swaps the sides.

**Hide** – shows the live picture alone; **Show** brings the reference back.

**×** – removes the reference.

## Limits

- The colour reference is not saved with the project; set it again after a reload.
- Scopes measure the live picture only, never the reference.
- Clips and Mini Timeline show video tracks only.

## Technical details

The panels of this workspace can also be added from the **Color** group of the **+** menu in any layout ([Layouts and panels](./UI-Layouts.md)). Internals: [Color grading internals](./Color-Internals.md).
