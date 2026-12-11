# Push Transitions

The next shot pushes the last one out of the frame, like a film strip moving on. Both pictures move together.

<!-- picture pending: kind=compare; shows=the same cut at 50 % as a Push in all four directions; callouts=; state=one cut from the harbour to the dancer, the transition switched between its kinds, playhead in the middle of the transition; caption=Push Left, Right, Up and Down at the middle of the cut. -->

## Try it

1. Open the **Transitions** panel and drag **Push** onto the cut between two clips. It starts as **Left**.
2. Click the transition in the timeline. **Properties** shows the **Push Direction** buttons.
3. Click **Up** to push the last shot out at the top.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## Directions

Choose one under **Push Direction** in Properties. When the panel's length field is empty (**Auto**), a push lasts 1 second.

**Left** – the last shot leaves to the left, the next one comes in from the right.

**Right** – the last shot leaves to the right, the next one comes in from the left.

**Up** – the last shot leaves at the top, the next one comes in from below.

**Down** – the last shot leaves at the bottom, the next one comes in from above.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

## Limits

- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
