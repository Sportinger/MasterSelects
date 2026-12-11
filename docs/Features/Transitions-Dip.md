# Dip Transitions

The picture fades out to a colour, then the next shot fades up from it. A pause between two scenes: a new day, a new act.

<!-- picture pending: kind=compare; shows=the middle of the same cut as Black, White and a red Color dip; callouts=; state=one cut from the harbour to the dancer, the transition switched between its kinds, playhead in the middle of the transition; caption=Dip to Black, to White and to a chosen colour at the middle of the cut. -->

## Try it

1. Open the **Transitions** panel and drag **Dip** onto the cut between two clips. It starts as **Black**.
2. Click the transition in the timeline. **Properties** shows the **Dip Color** buttons.
3. Click **Color**, then pick a colour in the field that appears below the buttons, for example a deep red.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Dip Color** in Properties. When the panel's length field is empty (**Auto**), a dip lasts 2 seconds.

**Black** – fades out to black and up again. The classic.

**White** – fades out to white: brighter, like a memory or a flash.

**Color** – fades out to a colour you choose in the colour field that appears below the buttons once **Color** is chosen. Default black.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

## Limits

- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
