# Wipe Transitions

An edge moves across the picture and uncovers the next shot behind it. Clear and graphic, good for a change of place or a list of items.

<figure class="docs-shot">

![The same cut at its middle as Wipe Left, Clock, Barn H and Barn V: the harbour and the dancer split by a soft straight edge, a clock hand, and an opening across and up and down](assets/transitions/wipe-kinds.webp)

<figcaption>The middle of the same cut as Left, Clock, Barn H and Barn V.</figcaption>
</figure>

## Try it

1. Open the **Transitions** panel and drag **Wipe** onto the cut between two clips. It starts as **Left**.
2. Click the transition in the timeline. **Properties** shows the **Wipe** buttons.
3. Click **Clock** or **Barn V** to change the way the edge moves.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The kinds

Choose one under **Wipe** in Properties. When the panel's length field is empty (**Auto**), a wipe lasts 2 seconds, a barn door 1.2.

**Left** – the edge travels to the left.

**Right** – the edge travels to the right.

**Up** – the edge travels up.

**Down** – the edge travels down.

**Center** – the next shot opens from the middle outwards to both sides; it looks the same as **Barn H**, only longer when the panel's length field is **Auto**.

**Clock** – the next shot sweeps in clockwise from 12 o'clock, like a clock hand.

**Barn H** – two doors open sideways from the middle.

**Barn V** – two doors open up and down from the middle.

Center, Barn H and Barn V open until the next shot fills the whole frame; no soft rim of the previous shot stays at the frame edges.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds, unless a kind names another limit; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

## Limits

- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each transition of this family is rendered as a small composition of the two clips with keyframes, the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
