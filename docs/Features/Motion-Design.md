# Motion Design

Motion Design gives you flat graphics that you draw and animate right on the timeline: rectangles, circles, polygons, stars and free paths, with fills, outlines and gradients, repeated in grids and rings. Two helpers go with them: a **Motion Null** that carries other layers along, and an **Adjustment Layer** that changes everything below it.

## Try it

1. Right-click empty space on a video track and choose **Add Layer → Motion → Star**.
2. Open **Properties → Motion**. Under **Shape** set **Points** to 6, and give the star a colour under **Appearances**.
3. Tick **Replicator** and choose **Radial**. Twelve stars? Set **Count** to 12.
4. In **Properties → Transform**, put a keyframe on the clip's **Rotation**, move the playhead and change it. The ring turns.

<!-- picture pending: kind=editor-shot; shows=a ring of twelve orange stars around a white circle over dark footage, the Motion tab of the star clip open in Properties; callouts=1 Shape, 2 Appearances, 3 Replicator, 4 Radial; state=a Star motion shape, Points 5, a radial Replicator with Count 12 and Radius 260, Auto orient on, an orange Color Fill and a white Stroke; caption=1 — Shape: the kind of shape and its size. 2 — Appearances: fills, outlines and gradients. 3 — Replicator: repeats the shape. 4 — Radial: twelve copies on a circle. -->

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

<!-- picture pending: kind=doc-clip-loop; shows=the same blue square repeated as Grid, Linear and Radial, side by side, with the replicator Rotation running 0 → 90° → 0; callouts=; state=three rectangle clips 80 × 80 px, Grid 5 × 5, Linear Count 8, Radial Count 12; Rotation keyed; caption=Grid, Linear and Radial with the same shape. The copies turn a little more each. -->

## Move layers together with a Motion Null

A **Motion Null** shows nothing in the export. Tie other layers to it with the [pick whip](./Timeline-Tracks.md#let-one-clip-follow-another), then move, turn or scale the null: all its children follow and keep their place relative to it. Nothing jumps when you tie or untie them. In the preview, the null has its own crosshair handle.

**Tip:** animate a whole lower third, its text and its bar, with two keyframes on one null instead of keyframes on every part.

## Change everything below with an Adjustment Layer

An **Adjustment Layer** has no picture of its own. Put a grade, a blur or almost any other effect on it, and it changes the layers below it, for as long as it lasts on the timeline. Its opacity, a mask or a blend mode limits how strong and where. More: [Adjustment layers](./Motion-Design-Adjustment-Layers.md).

## Draw the path of a move

Give a 2D clip two or more position keyframes and select it with the preview in **Edit** mode. The preview draws the path it travels as a dashed line, with one point for each keyframe and two small dots where the clip is one frame before and after the playhead. Select a point to show its handles, which bend the path into a curve.

- **Drag a point** to move that keyframe's position.
- **Drag a handle** to bend the path. Focus a handle and use the arrow keys for 1 pixel, **Shift** for 10.
- Every drag is one **Ctrl+Z**.

The path writes the normal position keyframes, so the [timeline and Graph mode](./Keyframes-Curves.md) show the same move. It hides while the editor plays and for 3D clips and cameras. The overlay button of the preview shows or hides it under **Layers**: [Overlays](./Preview-Overlays.md#what-you-can-show).

<!-- picture pending: kind=doc-clip-operation; shows=dragging a position point of a flying title in the preview, then pulling a handle so the straight path becomes an arc; callouts=; state=text clip with three position keyframes, preview in Edit mode, playhead paused; caption=Drag a point to move the key, pull a handle to bend the path. -->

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
