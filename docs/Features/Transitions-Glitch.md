# Glitch Transitions

The picture breaks up like a damaged signal or file, and the next shot comes through. For music, tech and anything digital.

<figure class="docs-shot">

![The same cut at its middle as Blocks, CRT, RGB and Mosaic: the dancer through glitching blocks, the harbour collapsed into a thin line, split colours and large pixels](assets/transitions/glitch-kinds.webp)

<figcaption>Blocks, CRT, RGB and Mosaic at the middle of the cut.</figcaption>
</figure>

## Try it

1. Open the **Transitions** panel and drag **Glitch** onto the cut between two clips. It starts as **Blocks**.
2. Click the transition in the timeline. **Properties** shows the **Glitch** buttons.
3. Click **RGB** to split the colours instead.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Glitch** in Properties.

**Blocks** – the next shot appears through glitching blocks. 0.9 seconds, at most 4.

**CRT** – the last shot collapses into a bright line, like an old TV switched off. 1 second, at most 4.

**RGB** – the colours split apart through the cut. 0.8 seconds, at most 3.

**Mosaic** – the picture breaks into large pixels and back. 0.9 seconds, at most 4.

**Lines** – scan lines disturb the picture like a bad TV signal. 0.85 seconds, at most 4.

**Datamosh** – a real codec glitch: the motion of the next shot smears the last picture. It starts at the cut, lasts 2 seconds (0.2 to 8) and has to be baked once: [Datamosh](./Transition-Compositions.md#datamosh).

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

**Seed** – picks another random arrangement of the blocks, for **Blocks**. Any whole number from 0 to 1,000,000; default 0. The same seed always gives the same result.

**Data Rate** (Datamosh) – how rough the glitch is, 0.25 to 20 Mbps, default 8; lower is rougher. Below it, **Codec Bake** with **Bake Datamosh** renders the glitch once: [Datamosh](./Transition-Compositions.md#datamosh).

## Limits

- Until it is baked, Datamosh shows only the next shot, like a hard cut.
- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
