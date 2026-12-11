# Light Transitions

Light hides the cut: a flash, a warm leak at the edge of the film, a lens flare or a burn. Good for music videos, memories and anything analog.

<figure class="docs-shot">

![The same cut at its middle as Flash, Leak, Flare and Burn: the frame white, a pale beam over the harbour, a light streak across both shots and a warm orange glow over both](assets/transitions/light-kinds.webp)

<figcaption>Flash, Leak, Flare and Burn at the middle of the cut.</figcaption>
</figure>

## Try it

1. Open the **Transitions** panel and drag **Light** onto the cut between two clips. It starts as **Flash**.
2. Click the transition in the timeline. **Properties** shows the **Light** buttons.
3. Click **Leak** and change its **Color** for a cooler or warmer light.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Light** in Properties.

**Flash** – a short white flash over the cut, with a fast dissolve below it. 0.8 seconds, at most 3.

**Leak** – a warm analog light leak washes in from the edge. 1.25 seconds.

**Sweep** – a bright diagonal band sweeps across the picture. 1.1 seconds.

**Chroma** – coloured streaks split and wash across the cut. 1.1 seconds.

**Flare** – a lens flare streak and its ghosts pass over the cut. 1.15 seconds.

**Burn** – a warm burning edge and an overexposed wash uncover the next shot. 1.2 seconds.

**Flicker** – the picture flickers like an old projector. 0.9 seconds, at most 4.

**Film Roll** – the picture rolls vertically like a slipping film, with motion blur. 0.9 seconds, at most 4.

**Bloom** – a soft glow and a dark edge hide the cut. 1.1 seconds.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

**Color** – the colour of the light, for **Leak** (default warm orange), **Sweep** (pale yellow), **Chroma** (pink), **Flare** (pale blue) and **Burn** (orange).

## Limits

- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
