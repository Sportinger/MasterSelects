# Pattern Transitions

The next shot appears through a pattern: squares, dots, blinds, splashes of paint or breaking glass. Playful and graphic.

<!-- picture pending: kind=compare; shows=the middle of the same cut as Checker, Dots, Blinds H and Shatter; callouts=; state=one cut from the harbour to the dancer, the transition switched between its kinds, playhead in the middle of the transition; caption=Checker, Dots, Blinds H and Shatter at the middle of the cut. -->

## Try it

1. Open the **Transitions** panel and drag **Pattern** onto the cut between two clips. It starts as **Checker**.
2. Click the transition in the timeline. **Properties** shows the **Pattern** buttons.
3. Click **Shatter** and try another **Seed** for a different break.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Pattern** in Properties. When the panel's length field is empty (**Auto**), most last 1.1 seconds; Puzzle, Shatter and Magnetic 1.25.

**Checker** – a checkerboard of squares.

**Random** – large blocks in random order.

**Splat** – splashes of paint.

**Dots** – growing dots, like a polka-dot curtain.

**Bars** – vertical bars, one after another.

**Blinds H** – horizontal blinds opening.

**Blinds V** – vertical blinds opening.

**Zig-Zag** – a zig-zag edge of blocks.

**Puzzle** – panels slide like a sliding puzzle.

**Shatter** – the last shot breaks into pieces of glass over the next one.

**Magnetic** – tiles grow out from the middle and slide into place, the middle ones first.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging the edges in the timeline or choosing another kind does not hold that upper limit. Choosing another kind keeps the current length.

**Seed** – picks another random break, for **Shatter**. Any whole number from 0 to 1,000,000; default 0. The same seed always gives the same result.

## Limits

- **Seed** also shows for **Puzzle** and **Magnetic**, but changes nothing there, or almost nothing.
- **Hex** and **Ink** are greyed out and cannot be chosen.
- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
