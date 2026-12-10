# Stylize Transitions

The picture is bent, rippled or broken up by a look, and the next shot comes out of it. Dreamy and strange.

<!-- picture pending: kind=compare; shows=the middle of the same cut as Noise, Water, Swirl and Kaleido; callouts=; state=one cut from the harbour to the dancer, the transition switched between its kinds, playhead in the middle of the transition; caption=Noise, Water, Swirl and Kaleido at the middle of the cut. -->

## Try it

1. Open the **Transitions** panel and drag **Stylize** onto the cut between two clips. It starts as **Noise**.
2. Click the transition in the timeline. **Properties** shows the **Stylize** buttons.
3. Click **Swirl** for a twist from the middle.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Stylize** in Properties.

**Noise** – the next shot appears through grain. 1.2 seconds.

**Water** – ripples spread from the middle like a drop in water. 1.2 seconds.

**Swirl** – the picture twists around its middle. 1.15 seconds.

**Kaleido** – the picture breaks into mirrored prism pieces. 1.15 seconds.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). **Duration** runs from 0.1 to 5 seconds unless a kind names another limit; choosing another kind keeps the current length.

**Seed** – picks another random pattern, for **Noise**, **Water** and **Swirl**. Any whole number from 0 to 1,000,000; default 0. The same seed always gives the same result.

## Limits

- **Melt**, **Fly Eye**, **Thermal**, **Dream** in the Stylize list are shown, but clicking them does nothing.
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
