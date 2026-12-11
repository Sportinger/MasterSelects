# Zoom Transitions

The camera seems to rush into or out of the picture, and the next shot is there. Fast and direct.

<figure class="docs-shot">

![The same cut shortly before its middle as Zoom In, Zoom Out, Spin and Blur](assets/transitions/zoom-kinds.webp)

<figcaption>Zoom In, Zoom Out, Spin and Blur shortly before the middle of the cut.</figcaption>
</figure>

## Try it

1. Open the **Transitions** panel and drag **Zoom** onto the cut between two clips. It starts as **Zoom In**.
2. Click the transition in the timeline. **Properties** shows the **Zoom** buttons.
3. Click **Blur** for a zoom with strong radial blur.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Zoom** in Properties.

**Zoom In** – zooms into the next shot with a soft blend. 1.1 seconds.

**Zoom Out** – zooms out of the last shot into the next one. 1.1 seconds.

**Spin** – zooms through the cut with a slight turn. 1.2 seconds.

**Blur** – pushes through the cut with zoom blur on both shots. 1.15 seconds.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

## Limits

- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
