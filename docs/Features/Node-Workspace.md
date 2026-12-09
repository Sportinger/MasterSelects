[Back to Features](./README.md)

# Nodes

The Nodes tab shows how the picture of a clip is made: each effect is a card, and cables carry the picture from card to card. Add cards, plug them together and watch the result at every step.

<figure class="docs-shot">

![A small node graph beside its result: a harbour video runs through Kaleidoscope and Hue Shift, and an Oscillator drives the colour.](./assets/nodes/first-result.webp)

<figcaption>1 — Source: your clip. 2 — Effect: changes the picture. 3 — Control: sends a number that moves a setting. 4 — Target: the finished picture. Right: what you see in the preview.</figcaption>
</figure>

## What you can do with it

- **See every step.** Each card shows its own small picture, so you find the place where a look goes wrong.
- **Make settings move by themselves.** Plug in an Oscillator, a marker or a random wobble instead of setting keyframes.
- **Look inside an effect.** Many effects open up into smaller nodes that you can change.

## How it works

<figure class="docs-shot">

![Source, Kaleidoscope, Hue Shift and Target in a row, joined by solid picture cables. An Oscillator below sends a number to Hue Shift over a dashed cable.](./assets/nodes/flow.svg)

<figcaption>The picture runs from left to right. A number can drive a setting on the way.</figcaption>
</figure>

There are two kinds of cable to know. **Picture cables** carry the image. **Number cables** turn a knob for you.

## Try it in one minute

1. Click a video clip in the timeline and open the **Nodes** tab. Choose **Active** in the list at the top left.
2. Right-click the empty canvas, type `kaleidoscope` and pick the row marked **Effects**.
3. Look at the new card: it already sits between Source and Target, and the preview shows the pattern.

**Next:** [Build your first node graph](./guides/first-node-graph.md) goes on from here and makes the colours move.

## Ideas

| A look in three nodes | A pulse on the beat | A figure that walks |
|---|---|---|
| ![A rainy neon street with glowing lights and colour fringes.](./assets/nodes/idea-look.webp) | ![A dancer on a stage, slightly enlarged on the beat.](./assets/nodes/idea-pulse.webp) | ![A yellow stick figure in mid-step.](./assets/nodes/idea-walk.webp) |
| Glow, RGB Split and Vignette in a row. | Markers make the picture jump. | One click on **Walk** wires every joint. |

[Node ideas](./guides/node-ideas.md) shows how to build each of them.

## Find your way

| I want to… | Read |
|---|---|
| move around, group cards and tidy cables | [The node canvas](./Node-Canvas.md) |
| add nodes and effects, or save my own | [Adding nodes](./Node-Adding.md) |
| understand the small pictures on the cards | [Previews on the cards](./Node-Previews.md) |
| make a setting move by itself | [Controls that drive settings](./Node-Parameter-Sources.md) |
| use and share keyframe curves | [Keyframe nodes](./Node-Keyframes.md) |
| animate a stick figure | [Stick figures](./Node-Stick-Figures.md) |
| see the whole timeline as a graph | [The timeline as a graph](./Node-Timeline-View.md) |
| follow a face or steady a shot | [Face Cables and stabilization](./Node-Tracking.md) |
| work with 3D, voxels or splats | [Nodes for 3D scenes](./Node-3D-Scenes.md) |
| let the AI build a graph | [Nodes and the AI agent](./Node-AI.md) |

For developers: [how the Node Workspace works inside](./Node-Workspace-Internals.md).
