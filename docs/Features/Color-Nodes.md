# Nodes, versions and windows

A grade can hold several corrections, each with its own job, and several looks to switch between. First steps: [Color Correction](./Color-Correction.md).

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Color card in the Effects tab with the Version row and the corrections Camera match, Faces and Look; Faces has an ellipse window, drawn over the dancer's face in the Preview, and Look reads not connected.](./assets/color/color-card.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 731" aria-hidden="true" focusable="false">
<defs><marker id="color-card-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M686 213 L770 213" marker-end="url(#color-card-arrow)" />
<circle class="docs-shot-number" cx="686" cy="213" r="18" /><text x="686" y="213" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M663 632 L747 632" marker-end="url(#color-card-arrow)" />
<circle class="docs-shot-number" cx="663" cy="632" r="18" /><text x="663" y="632" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M883 432 L883 348" marker-end="url(#color-card-arrow)" />
<circle class="docs-shot-number" cx="883" cy="432" r="18" /><text x="883" y="432" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M920 87 L920 171" marker-end="url(#color-card-arrow)" />
<circle class="docs-shot-number" cx="920" cy="87" r="18" /><text x="920" y="87" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M813 607 L897 607" marker-end="url(#color-card-arrow)" />
<circle class="docs-shot-number" cx="813" cy="607" r="18" /><text x="813" y="607" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Version: the look this clip shows. 2 — + Correction. 3 — Window: limits a correction to a shape. 4 — Nodes: opens the colour graph. 5 — not connected: this correction does not change the picture.</figcaption>
</figure>

Split a grade into small steps, such as "Camera match", "Faces" and "Look". Each step can be switched off on its own, so you see what it does.

## Options

### The Color card

The **Effects** tab in **Properties** shows the grade as the **Color** card, next to the clip's other effects.

**Bypass Color** – the on/off button in the card's header; it switches the whole grade off and on. Off shows the clip without colour correction.

**Nodes** – opens the colour graph of the clip in the **Nodes** panel ([The graph](#the-graph)).

**↑** and **↓** – move the grade earlier or later among the clip's effects. An effect above the card works on the ungraded picture, one below it on the graded one.

**×** – removes the grade, with its colour keyframes and node connections. Undo brings it back.

### Corrections

Each correction is a section of the card, named in its header.

**Name** – what the correction is for. The name also shows in the **Correction node** list of the Color tab.

**Window** – limits the correction to a shape: [Windows](#windows).

**Tone**, **Levels**, **Creative**, **Balance**, **Wheels / Lift** … **Wheels / Offset** and **Window** – every value of the correction as a number row. They are the values of the Color tab with their plain names and scale: **Vibrance** is Color Boost, **Black** and **White** are Black Point and White Point, and Saturation 1 is unchanged here (50 in the Color tab). Each row has a keyframe diamond and can be driven by a node ([Parameter sources](./Node-Parameter-Sources.md)); a driven value is locked in the Color tab.

**Bypass** in the correction's header – switches this correction off and on.

**×** in the header – removes the correction. The last one cannot be removed; switch it off instead.

**not connected** – the correction is not on the path from Input to Output in the graph, so it does not change the picture. Connect it in **Nodes**.

**+ Correction** – adds a correction after the others, in the current version.

### Versions

A version is a complete look of the clip: its corrections and their values. Keep "Day" and "Night", or "Normal" and "Projection", and switch between them without losing either.

**Version** – the look this clip shows. Greyed while there is only one.

**Copy** – makes a new version from the one shown, named "… copy", and switches to it.

**Delete** – removes the version shown. Clips showing it switch to another one. Greyed while there is only one version.

**Version name** – renames the version shown.

Keyframes of colour values belong to their version.

## Windows

A window limits a correction to an ellipse or a box, like a light that only falls on one place. Two corrections with the same window make a local grade: one brightens the performer inside, the other darkens the stage outside.

<figure class="docs-shot docs-clip">
<video src="assets/color/clips/color-window-ellipse.mp4" poster="assets/color/clips/color-window-ellipse.webp" width="1280" height="678" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer chooses Ellipse in the Window row of the correction Faces; a small ellipse appears in the middle of the Preview, the pointer drags it onto the dancer's face and pulls its right handle a little wider, and the face brightens inside it."></video>
<figcaption>Choose Ellipse, drag the window onto the face, widen it with the right handle.</figcaption>
</figure>

**Whole**, **Ellipse**, **Rect** – the shape. **Whole** corrects the entire picture and is the default. Choosing a shape shows the window in the Preview.

**Invert** – corrects everything outside the window instead of inside. Off by default.

**Show window outline** – the eye at the right of the row shows or hides the outline in the Preview. Your choice is remembered in this browser.

In the Preview, a solid line marks the edge and dashed lines mark where the soft edge starts and ends. Drag inside the window or its centre point to move it, the right handle to change the width and the lower handle to change the height. The label "corrects inside ⇄ invert" switches **Invert**. Windows of several corrections that sit in the same place move together. The outline is hidden while you edit masks in the **Masks** tab.

The **Window** value group holds the same settings as numbers:

**Shape (0 off, 1 ellipse, 2 box)** – 0 whole picture, 1 ellipse, 2 box. Default 0.

**Center X** and **Center Y** – the middle of the window in the clip's own picture, before its transform: 0 is the left or top edge, 1 the right or bottom edge. The window turns and moves with the clip, so it stays on the same part of the picture. −0.5 to 1.5, default 0.5.

**Width** and **Height** – the size, as a share of the picture. 0.01 to 3, default 0.5.

**Softness** – how gently the correction fades at the edge. 0 is a hard cut. 0 to 1, default 0.3.

**Outside (0 in, 1 out)** – 0 corrects inside, 1 outside. Default 0.

All window values can be keyframed, so a window can follow a performer. While a window is animated, dragging it in the Preview sets keyframes at the playhead.

## One look for a whole camera

In a multicam edit or a long recording, one camera file is often cut into many clips. Grade one of them and let all the others follow.

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 170" role="img" aria-labelledby="color-camera-grade-title">
<title id="color-camera-grade-title">Clips A1 to A3 of camera A share one grade; A1 and A3 show the version Normal, A2 the version Projection. Clips B1 and B2 of camera B keep their own grades.</title>
<rect class="docs-diagram-lane" x="0" y="20" width="640" height="56" rx="4" />
<text x="8" y="14">Video track</text>
<rect class="docs-diagram-clip--alt" x="10" y="28" width="130" height="40" rx="3" /><text x="22" y="53">A1 · Normal</text>
<rect class="docs-diagram-clip" x="146" y="28" width="90" height="40" rx="3" /><text x="158" y="53">B1</text>
<rect class="docs-diagram-clip--alt" x="242" y="28" width="150" height="40" rx="3" /><text x="254" y="53">A2 · Projection</text>
<rect class="docs-diagram-clip" x="398" y="28" width="90" height="40" rx="3" /><text x="410" y="53">B2</text>
<rect class="docs-diagram-clip--alt" x="494" y="28" width="136" height="40" rx="3" /><text x="506" y="53">A3 · Normal</text>
<rect class="docs-diagram-highlight" x="6" y="96" width="628" height="64" rx="4" />
<text x="18" y="122">Camera A grade (Whole camera on): versions Normal and Projection</text>
<text class="docs-diagram-muted" x="18" y="146">B1 and B2 keep their own grades</text>
</svg>
<figcaption>All clips of camera A edit one grade. Each clip picks its own version.</figcaption>
</figure>

**Whole camera** – the switch at the top of the Color tab, on a video clip whose file is used by two or more clips. Outside a multicam edit it reads **All clips of this file**. Switch it on and the clip's current look becomes the camera's look: every clip of that file follows it, and editing any of them edits all. Clips cut later from the same camera take it over, and the camera's slot in the Multi Preview shows it. Switch it off and every clip keeps the current look as its own grade. Off by default.

**Versions of a camera** – the camera's versions are its looks, but each clip chooses its own. So camera A can show "Projection" in the projection scenes and "Normal" everywhere else: choose the version under **Version** on each clip. Editing a version changes every clip that shows it.

**All N** and **This clip** – in a shared grade, each correction's header says how far it reaches. **All 5** means its changes apply to all five clips. Click it to make it **This clip**: the correction then works only on the selected clip, after the shared ones, and disappears from the other clips. Click again to share it.

An adjustment layer shares its grade the same way with every adjustment layer of the same label colour on its track; the Color tab then shows a **Group** row.

## The graph

<figure class="docs-shot docs-shot--graph">

<div class="docs-shot-stage">

![The colour graph of a clip in the Color Nodes panel: Input, two Primaries nodes in a row and Output, with the Add color node list above.](./assets/color/color-node-graph.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 451" aria-hidden="true" focusable="false">
<defs><marker id="color-node-graph-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M102 402 L102 318" marker-end="url(#color-node-graph-arrow)" />
<circle class="docs-shot-number" cx="102" cy="402" r="18" /><text x="102" y="402" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M378 428 L378 344" marker-end="url(#color-node-graph-arrow)" />
<circle class="docs-shot-number" cx="378" cy="428" r="18" /><text x="378" y="428" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M931 402 L931 318" marker-end="url(#color-node-graph-arrow)" />
<circle class="docs-shot-number" cx="931" cy="402" r="18" /><text x="931" y="402" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M250 23 L166 23" marker-end="url(#color-node-graph-arrow)" />
<circle class="docs-shot-number" cx="250" cy="23" r="18" /><text x="250" y="23" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Input: the clip's picture. 2 — Primaries: one correction. 3 — Output: what the clip shows. 4 — Add color node…: adds a node.</figcaption>
</figure>

The graph shows the order of the corrections. Open it with **Nodes** on the Color card, or in the **Color Nodes** panel of the Color workspace. A new grade starts as **Input** → **Primaries** → **Output**.

**Add color node…** above the graph, or a right-click into it, adds a node: **Primaries**, **Color Wheels**, **Parallel Mixer**, **Layer Mixer**, **Key Mixer**, **Splitter**, **Combiner**, **External Source** and **Alpha Output**. Right-click a node for **Delete Node**, a cable to remove it. Zoom, move and wire as in the Node Workspace: [Canvas navigation](./Node-Canvas.md#move-around). Every change is one undo step; a change that is not possible says why above the graph.

**Primaries** and **Color Wheels** both hold a full correction; the type only decides which tool the Color workspace opens for it.

The picture follows the cables from **Input** to **Output**: every correction on that path is applied, one after another. Image cables carry the picture, key cables a matte.

## Copy a grade

Right-click a graded clip on the timeline and choose **Effects → Copy Color**, then right-click another clip, or one of several selected clips, and choose **Effects → Paste Color**. The grade and its colour keyframes go to every selected clip. On picture and text clips the two entries sit directly in the menu.

## Limits

- A clip renders at most eight corrections; further ones on the path are left out.
- Mixers, Splitter, Combiner, External Source and Alpha Output can be placed and wired, but the picture does not blend branches: where several corrections feed one node, they are applied one after another.
- Windows are ellipses and boxes, without rotation or free shapes.

## Technical details

Versions, nodes, windows and the camera grade are saved with the project. The camera grade belongs to the media file and is shared through it. More: [Color grading internals](./Color-Internals.md).
