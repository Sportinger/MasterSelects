# 3D Transitions

The picture turns in space like a card or a page, and the next shot turns in behind it. More playful than a flat wipe, good for a change of topic.

<!-- picture pending: kind=compare; shows=the middle of the same cut as Flip H, Card Spin, Tumble and 3D Roll; callouts=; state=production build, one cut from the harbour to the dancer, the transition switched between its kinds, playhead in the middle of the transition; caption=Flip H, Card Spin, Tumble and 3D Roll at the middle of the cut. -->

## Try it

1. Open the **Transitions** panel and scroll to its **3D** section. Drag **Flip** onto the cut between two clips. It starts as **Flip H**.
2. Click the transition in the timeline. **Properties** shows the **Flip** buttons.
3. Click **Flip V** to turn the picture around its level middle line instead.

How to add, change and remove transitions in general: [Using transitions](./guides/using-transitions.md).

## The families

The **3D** section of the panel holds four families: **Flip**, **Tumble**, **Roll** and **Spin**. Opened in the panel, a family lists its kinds by their full names, such as **Flip Horizontal** or **Tumble Away**. In Properties, the buttons of the family in use sit under its name; **Effect** switches to another family. When the panel's length field is empty (**Auto**), each kind comes with the length named below.

**Flip H** (Flip) – the picture turns away around its upright middle line, and the next shot turns in from the other side. 1.2 seconds.

**Flip V** (Flip) – the same turn around the level middle line, so the picture tips over. 1.2 seconds.

**Tumble** (Tumble) – the last shot tips backwards and tumbles away into the distance while the next one settles in. 1.3 seconds.

**3D Roll** (Roll) – the picture rolls through the cut around its level middle line, with a slight tilt. 1.3 seconds.

**Card Spin** (Spin) – the picture turns like a single card, shrinking a little and tilting as it goes. 1.4 seconds.

**Spinback** (Spin) – the last shot spins backwards into the depth and gets smaller while the next one comes forward. 1.35 seconds.

In **Flip H**, **Flip V**, **Card Spin** and **3D Roll**, the last shot is gone before the next one appears: for a moment in the middle both stand edge-on and the frame is black. **Tumble** and **Spinback** blend the two shots while they turn.

## Options

**Effect**, **Duration**, **Source Handles** and **Remove Transition** work as for every transition: [Dissolve options](./Transitions-Dissolve.md#options). In the **Duration** field you can set 0.1 to 5 seconds; dragging an edge in the timeline or choosing another kind also stops at that limit and says so, for example “Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.” Choosing another kind keeps the current length if the new kind allows it.

## Limits

- Cube, door, fold and page-peel transitions are not available yet.
- Choosing another kind builds the transition anew; changes you made inside its composition are lost: [Transition compositions](./Transition-Compositions.md#what-stays-yours).
- The sound of the two clips is not blended; for a sound fade use a Crossfade with **Include audio**: [Dissolve](./Transitions-Dissolve.md).
- Where two partly see-through layers overlap during the transition, such as a title over a title, the colour comes out slightly too bright.

## Technical details

Each 3D transition is rendered as a small composition of the two clips with opacity and 3D transform keyframes (rotation, depth and scale), the same in the preview and the export. Double-click it to change those layers: [Transition compositions](./Transition-Compositions.md). Internals: [Transition compositions internals](./Transition-Compositions-Internals.md).
