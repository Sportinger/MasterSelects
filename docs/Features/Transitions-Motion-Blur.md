# Motion Blur Transitions

The camera seems to swing so fast that the picture smears, and the next shot is there. Energetic, good for action and travel.

<!-- picture pending: kind=compare; shows=the middle of the same cut as Directional and Whip Pan; callouts=; state=one cut from the harbour to the dancer, the transition switched between its kinds, playhead in the middle of the transition; caption=Directional and Whip Pan at the middle of the cut. -->

## Try it

1. Open the **Transitions** panel and drag **Motion Blur** onto the cut between two clips. It starts as **Directional**.
2. Click the transition in the timeline. **Properties** shows the **Motion Blur** buttons.
3. Click **Whip Pan** for a faster, harder swing.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Motion Blur** in Properties.

**Directional** – a dissolve in which both shots smear sideways. 1 second.

**Whip Pan** – a fast sideways swing through the cut with strong blur. 0.8 seconds, at most 3.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging the edges in the timeline or choosing another kind does not hold that upper limit. Choosing another kind keeps the current length.

## Limits

- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
