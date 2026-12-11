# Knots, knits and fabric

The shape nodes of a [Weave](./Weave.md) graph make the threads themselves: a woven grid, a knot, knitted rows or a knitted ball. Everything after them only moves and dresses these curves.

<!-- picture pending: kind=doc-clip-loop; shows=four shape nodes on black in a 2 × 2 grid, each through Yarn Profile and Strand Render, while the camera orbits slowly: Weave Pattern (plain), Knot (Reef Knot), Celtic Knot (3 × 2) and Knit (16 × 12); callouts=none; state=four Weave effects on four Blank Clips in a 2 × 2 layout, default values except the named shapes, cream wool Fiber Material; caption=Top: Weave Pattern and a reef knot. Bottom: Celtic Knot and Knit, at their default sizes. -->

Add a shape node like any node: right-click the empty canvas of a Weave graph and type its name. Connect its **Curves** output to the next node, and end the chain with **Yarn Profile** and **Strand Render**, or nothing is drawn as yarn. Sizes are in scene units: with the default camera, about 2.4 units fill the width of the frame.

**Tip:** every shape node shows a small wireframe of its curves on its card, with the number of curves and points. Watch it while you change a value.

## Weave Pattern

Woven cloth: upright threads (warps) and crosswise threads (wefts) that pass over and under each other. It is the only node made just for weaving.

**Pattern** – which thread lies on top at each crossing. **Plain** alternates at every crossing, **Twill 2/2** and **Twill 2/1** make diagonal ribs like denim, **Satin 5** lets threads float over four others for a smooth face, **Basket 2/2** pairs the threads. Default Plain.

**Warp Threads** – how many upright threads. 1 to 1,024, default 24.

**Weft Threads** – how many crosswise threads. 1 to 1,024, default 16.

**Width** and **Height** – the size of the whole cloth. 0 to 100 scene units, default 2.4 × 1.6.

**Crimp** – how far a thread bends up and down as it passes over and under. 0 lies flat, 0.03 reads as real cloth, much more makes a loose, bouncy net. 0 to 10, default 0.03.

**Points per Crossing** – how smooth each thread is between two crossings. Raise it for close-ups. 2 to 64, default 16.

## Knot

Closed knot curves whose crossings pass over and under each other.

**Shape** – **Trefoil** (the simple knot), **Figure Eight**, **Reef Knot** (two ropes whose bights lock around each other, both ends of each rope on one side) or **Torus Knot**. Default Trefoil.

**Torus P** and **Torus Q** – only for Torus Knot: how often the curve winds around the ring and through its hole. They must not share a common divisor (2 and 3 work, 2 and 4 do not); otherwise the card shows an error. 1 to 32, default 2 and 3.

**Size** – how large the knot is. 0 to 100, default 0.6.

**Depth** – how far the crossings lift apart, so the ropes clearly pass over and under. Match it to the yarn thickness. 0 to 10, default 0.12.

**Points** – how smooth the curve is. 16 to 65,536, default 720.

**Remix:** wire Knot (Reef Knot) into a [Rod Simulation](./Weave-Ropes.md#tighten-a-knot) and pull the ends: the two ropes lock together.

## Celtic Knot

Plaitwork on a grid of cells: threads run diagonally, turn round in loops at the border and alternate over and under like a plain weave.

**Columns** and **Rows** – the number of cells. 1 to 64, default 3 × 2.

**Cell Size** – the size of one cell. 0 to 100, default 0.3.

**Height** – how far the crossings lift apart. 0 to 10, default 0.03.

**Points per Step** – smoothness between two crossings. 2 to 64, default 10.

**Roundness** – how round the loops at the border are. 0 makes sharp corners, 2 wide bows. 0 to 2, default 0.6.

## Knit

Knitted fabric (stockinette): one curve per row, its loops reaching through the loops of the row below.

**Stitches** – loops per row. 1 to 512, default 16.

**Rows** – how many rows. 1 to 512, default 12.

**Stitch Width** – the width of one loop. 0.001 to 100, default 0.12.

**Loop Height** – how tall a loop is. 0 to 100, default 0.09.

**Row Spacing** – the distance between rows. Smaller than twice the Loop Height, so the rows interlock. 0 to 100, default 0.108.

**Depth** – how far the loop heads and the bends between loops sit in front of the loop legs. 0 to 10, default 0.03.

**Lean** – how wide the loops open. 0 to 4, default 1.5.

**Points per Stitch** – smoothness of each loop. 4 to 128, default 24.

With the defaults, a yarn up to about a quarter of the stitch width (Yarn Profile **Radius** 0.015) fits between the loops without touching.

**Remix:** for fabric that knits itself, wire Knit into **Thread Along**, set **Ahead** to **Trail** and keyframe **Progress** from 0 to 1: the rows form one after another while the rest of each thread streams in from outside. See [Moving threads](./Weave-Motion.md#thread-along).

## Knit Sphere

A hollow ball of closed, horizontal yarn rings that turn round and round. In a window at the lower front, the passing yarn folds into knitted loops and opens again on the other side. It needs no simulation, and with constant values it loops seamlessly over whole turns: 20 seconds at the default Speed.

<figure class="docs-shot docs-clip">
<video src="assets/weave/weave-knit-sphere.mp4" poster="assets/weave/weave-knit-sphere.webp" width="720" height="720" autoplay muted loop playsinline preload="none" aria-label="A sphere of horizontal cream yarn rings turning on black; in a window at the lower front the rings knit into loose loops and open again"></video>
<figcaption>Knit Sphere at its defaults: the loops form at one edge of the window and open at the other.</figcaption>
</figure>

**Sphere Radius** – the size of the ball. 0.001 to 100, default 0.8.

**Band Half Height / Radius** – how far the rings reach up and down from the middle. Lower it for a band around the equator. 0.01 to 0.94, default 0.94.

**Rings** – how many rings of yarn. 2 to 512, default 28.

**Stitches per Ring** – how many loops fit around one ring. 4 to 512, default 32.

**Loop Height** – how tall a loop is. 0 to 100, default 0.052.

**Depth** – how far loop heads sit in front of the legs. 0 to 10, default 0.016.

**Lean** – how wide the loops open. 0 to 4, default 1.5.

**Speed (turns/s)** – how fast the rings turn. 0.05 is one turn in 20 seconds, 0 stops, negative turns the other way. −2 to 2, default 0.05.

**Phase (turns)** – shifts the turn; keyframe it to place the motion exactly. −100 to 100, default 0.

**Zone Width (deg)** – how wide the knitting window is around the ball. 0 to 360 degrees, default 90.

**Zone Center** – the height of the window: its height divided by the radius, negative below the middle. −1 to 1, default −0.38.

**Zone Height** – how tall the window is. 0.01 to 2, default 0.6.

**Edge Softness** – how gradually loops form and open at the window's edges. 0.01 to 1, default 0.65.

**Points per Stitch** – smoothness of each loop. 8 to 128, default 24.

Its **Motion Seconds** input takes a separate clock, such as [Motion Time](./Weave-Motion.md#motion-time), so the turning can speed up and slow down; Speed still sets the turns per second of that clock. The clock must be one value for the whole ball, not one per point.

Start with the defaults and a Yarn Profile **Radius** around 0.0055. Tall loops or thick yarn overlap, most near the poles and at the window edges. The ball has no yarn at its very poles, and the yarn does not keep its length while loops form. For a band of knitting, lower **Band Half Height / Radius** and centre a taller window on it.

## Curve Line and Strand Array

**Curve Line** makes one straight, centred curve: the start for waving strands or a single rope.

**Points** – how many points; more keeps a wave smooth. 2 to 65,536, default 2,000.

**Length** – how long the line is, in scene units. 0 to 100, default 2.

**Axis** – the direction it runs in: **X** (across), **Y** (up) or **Z** (towards you). Default Z.

**Strand Array** repeats every incoming curve side by side.

**Count** – how many copies. 1 to 4,096, default 8.

**Spacing** – the distance between neighbours, in scene units. 0 to 100, default 0.12.

**Axis** – the direction the copies line up in: **X**, **Y** or **Z**. Default X.

## Extend and Close Curve

**Extend** continues every curve straight past both ends, along the direction it ends in. Use it to let threads run on out of frame, so a [Rod Simulation](./Weave-Ropes.md#unravel-and-reverse) can pull them from there. Closed rings open at their seam.

**Length** – how far each end runs on, in scene units. 0 to 100, default 1.

**Points per End** – how many points the new straight part gets; more lets a simulation bend it smoothly. 1 to 4,096, default 64.

**Close Curve** joins each open curve back to its own start with a smooth bow behind it, so a knitted row becomes a closed ring. Put it before a Rod Simulation to make the closed rope part of the same simulation. It closes the shape, not the animation: a loop in time still needs matching start and end.

**Return Offset** – where the back of the bow sits, relative to the middle between the two ends: an offset in X, Y and Z, in scene units. Default 0, 0, −1 (behind).

**End Handles** – how far the bow leaves each end straight before it turns. 0 to 100, default 0.4.

**Return Points** – how smooth the bow is. 8 to 4,096, default 96.

Close Curve needs open curves whose ends are apart; otherwise the card shows an error.

## Limits

- Closed curves repeat their first point at the end. The yarn's twist meets at that seam.
- Shapes do not prevent threads from touching. For real contact use [Curve Contact](./Weave-Motion.md#curve-contact) or a [Rod Simulation](./Weave-Ropes.md).
- Very fine settings add up fast: a graph holds at most 1,048,576 points.

## Technical details

Graphs are built Y-up: +Y is the top of the frame and +Z faces the viewer, as in the 3D scene. The formulas of Weave Pattern, Knit and the Celtic plait are on [Curve graphs: inside](./Node-Curve-Internals.md#curve-graphs-weave). Developers: [Weave internals](./Weave-Internals.md).
