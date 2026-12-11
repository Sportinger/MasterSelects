# Motion Design

Motion Design gives you flat graphics that you draw and animate right on the timeline: rectangles, circles, polygons, stars and free paths, with fills, outlines and gradients, repeated in grids and rings. Two helpers go with them: a **Motion Null** that carries other layers along, and an **Adjustment Layer** that changes everything below it.

## Try it

1. Right-click empty space on a video track and choose **Add Layer → Motion → Star**.
2. Open **Properties → Motion**. Under **Shape** set **Points** to 6, and give the star a colour under **Appearances**.
3. Tick **Replicator** and choose **Radial**. Twelve stars? Set **Count** to 12.
4. In **Properties → Transform**, put a keyframe on the clip's **Rotation**, move the playhead and change it. The ring turns.

<figure class="docs-shot">

<div class="docs-shot-stage">

![Twelve orange stars on a ring around the dancer, and the Motion tab of the star clip with Shape Star, its appearances Fill and Stroke and the Replicator set to Radial with Count 12 and Radius 260.](./assets/motion/star-ring.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 717" aria-hidden="true" focusable="false">
<defs><marker id="star-ring-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M650 113 L734 113" marker-end="url(#star-ring-arrow)" />
<circle class="docs-shot-number" cx="650" cy="113" r="18" /><text x="650" y="113" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M650 286 L734 286" marker-end="url(#star-ring-arrow)" />
<circle class="docs-shot-number" cx="650" cy="286" r="18" /><text x="650" y="286" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M650 502 L734 502" marker-end="url(#star-ring-arrow)" />
<circle class="docs-shot-number" cx="650" cy="502" r="18" /><text x="650" y="502" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M908 604 L908 520" marker-end="url(#star-ring-arrow)" />
<circle class="docs-shot-number" cx="908" cy="604" r="18" /><text x="908" y="604" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Shape: the kind of shape and its size. 2 — Appearances: fills, outlines and gradients. 3 — Replicator: repeats the shape. 4 — Radial: twelve copies on a circle.</figcaption>
</figure>

**Tip:** to make a shape bigger, raise its **W** and **H** (or its radius) in the Motion tab rather than the clip's scale. The shape is drawn at its own size, so it stays sharp.

## What you can add

Everything is in **Add Layer → Motion** when you right-click empty space on a video track.

| Layer | What it is for |
|---|---|
| **Rectangle**, **Ellipse**, **Polygon**, **Star** | flat shapes: bars behind titles, frames, dots, badges |
| **Motion Null** | an invisible handle that moves, turns and scales the layers tied to it |
| **Adjustment Layer** | changes the picture of every layer below it |

A **Path**, a free line or outline of curves, comes from any shape: choose **Path** in the **Shape** list of its Motion tab. **Convert Solid to Motion Shape** in the right-click menu of a solid turns it into a rectangle of the standard size, 320 × 180 pixels, in the solid's colour. Its timing, effects and keyframes stay; a full-frame solid becomes small, so set **W** and **H** afterwards.

## Repeat a shape

The **Replicator** in the Motion tab copies the shape many times:

- **Grid** – rows and columns, like tiles.
- **Linear** – a row of copies, each one step further.
- **Radial** – copies on a circle or an arc, optionally turned to face outwards.

Each copy can be offset a little more than the one before: moved, turned, scaled and faded. With **Modifiers** the copies differ by chance, by a wave or by their distance to a point. Every control: [The Motion tab](./Motion-Design-Options.md#replicator).

<figure class="docs-shot docs-clip">
<video src="assets/motion/clips/replicator-modes.mp4" poster="assets/motion/clips/replicator-modes.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="Three groups of blue squares on black: a five by five grid, a column of eight and a ring of twelve. While the replicator Rotation runs to 90 degrees and back, each copy turns a little more than the one before."></video>
<figcaption>Grid, Linear and Radial with the same shape. The copies turn a little more each.</figcaption>
</figure>

## Move layers together with a Motion Null

A **Motion Null** shows nothing in the export. Tie other layers to it with the [pick whip](./Timeline-Tracks.md#let-one-clip-follow-another), then move, turn or scale the null: all its children follow and keep their place relative to it. Nothing jumps when you tie or untie them. In the preview, the null has its own crosshair handle.

**Tip:** animate a whole lower third, its text and its bar, with two keyframes on one null instead of keyframes on every part.

## Change everything below with an Adjustment Layer

An **Adjustment Layer** has no picture of its own. Put a grade, a blur or almost any other effect on it, and it changes the layers below it, for as long as it lasts on the timeline. Its opacity, a mask or a blend mode limits how strong and where. More: [Adjustment layers](./Motion-Design-Adjustment-Layers.md).

## Draw the path of a move

Give a 2D clip two or more position keyframes and select it with the preview in **Edit** mode. For a text clip the path hides while you type into it. The preview draws the path it travels as a dashed line, with one point for each keyframe and two small dots where the clip is one frame before and after the playhead. Select a point to show its handles, which bend the path into a curve.

- **Drag a point** to move that keyframe's position.
- **Drag a handle** to bend the path. Focus a handle and use the arrow keys for 1 pixel, **Shift** for 10.
- Every drag is one **Ctrl+Z**.

The path writes the normal position keyframes, so the [timeline and Graph mode](./Keyframes-Curves.md) show the same move. It hides while the editor plays and for 3D clips and cameras. The overlay button of the preview shows or hides it under **Layers**: [Overlays](./Preview-Overlays.md#what-you-can-show).

<figure class="docs-shot docs-clip">
<video src="assets/motion/clips/motion-path-arc.mp4" poster="assets/motion/clips/motion-path-arc.webp" width="1280" height="970" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the preview in Edit mode shows the dashed path of the title Act One with three position keys over the dancer. The pointer drags the middle point up, then pulls its two handles outwards, and the two straight lines become one arc."></video>
<figcaption>Drag a point to move the key, pull a handle to bend the path.</figcaption>
</figure>

## Ideas

| Idea | How |
|---|---|
| **A loading ring** | Ellipse, Radial replicator, Fade 0 %, keyframe the clip's Rotation |
| **A line that draws itself** | Path with a Stroke, keyframe **Trim End** from 0 to 1 |
| **A dashed line** | Path with a Stroke, then **Dash Length** and **Dash Gap** |
| **One grade for the whole film** | an Adjustment Layer over all tracks, graded in the Color tab |
| **Scattered confetti** | small Rectangle, Grid replicator, a **Random** modifier on offset and rotation |

## Limits

- Several shapes in one layer are not supported; use a Motion Null or a [composition](./Media-Compositions.md).
- A path is edited with numbers in the Motion tab, not by dragging its points in the preview.
- A Texture Fill freezes a picture or one frame of a video; it does not play.
- Copies of a replicator are copies of the drawn shape: they cannot each have their own text or picture.

## Find your way

| I want to… | Page |
|---|---|
| know every control of a shape | [The Motion tab](./Motion-Design-Options.md) |
| grade or blur many clips at once | [Adjustment layers](./Motion-Design-Adjustment-Layers.md) |
| animate shapes | [Keyframes](./Keyframes.md) |
| let the AI agent build a lower third | [Editable Motion Graphics](./Editable-Motion-Graphics.md) |

## Technical details

Shapes are drawn on the GPU into a transparent picture as big as the shape and all its copies, so effects, masks and export treat them like any other layer. Data, renderer, AI tools and the rules for adjustment layers: [Motion Design internals](./Motion-Design-Internals.md).
