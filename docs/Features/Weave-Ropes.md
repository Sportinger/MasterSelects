# Rope simulation

**Rod Simulation** turns any curves of a [Weave](./Weave.md) graph into ropes with thickness: they barely stretch, bend back towards straight, fall, rub against each other and can be pulled tight. Use it to tighten a knot, drop threads onto a floor or unravel a sweater row by row.

<figure class="docs-shot docs-clip">
<video src="assets/weave/weave-ropes-reef.mp4" poster="assets/weave/weave-ropes-reef.webp" width="900" height="600" autoplay muted loop playsinline preload="none" aria-label="A reef knot of two cream ropes on black being pulled tight: the four ends move outward and the two bights lock into each other"></video>
<figcaption>Knot (Reef Knot) into Rod Simulation with Pull 0.3: the ropes lock as the ends move out.</figcaption>
</figure>

Put Rod Simulation right after the shape node and before **Yarn Profile**. Its incoming curves are the ropes at rest at the start; curves whose last point repeats the first become closed rings. It must come before **Surface Bind**, and not after **Knit Passage Study** or another Rod Simulation.

Connect **Gravity**, **Wind** and **Turbulence** to its **Forces** input and a **Drag** node to **Drag**, as on Cloth Sheet. Without Gravity nothing falls.

**Tip:** match **Radius** to the Yarn Profile radius. Too small and the drawn yarn sinks into its neighbours; too large and ropes stop before they touch.

## Recipes

### Tighten a knot

Wire **Knot** (Reef Knot) → **Rod Simulation** → **Yarn Profile** → **Strand Render**. Leave **Pin** on **Curve ends** and set **Pull** to a small distance, such as 0.3. Over **Pull Time** the ends move outward and the two ropes lock. Pull further than the knot allows and the ropes stretch, sooner with higher **Friction**, because the knot jams earlier.

### Drop threads on a floor

A **Curve Line** (Axis **X**) into a **Strand Array** (Axis **Z**), then into Rod Simulation with **Pin** on **None**, **Floor** on **Floor plane** and a **Gravity** node on **Forces**: the threads fall, pile up and rub against each other.

### Unravel and reverse

A fabric that knits itself, without one thread ever passing through another, is its unravelling played backwards.

1. **Knit** → **Extend** (Length 4, so the rows run on far out of frame) → **Rod Simulation**.
2. Pin the far ends (**Curve ends**) and set **Pull** to about half the slack of a row: a row is much longer than the fabric is wide.
3. Feed **Pull Start** from **Curve Info**: Strand Index × −0.7 + 7.7 pulls the top row of twelve first and each row below 0.7 seconds later, the way a sweater unravels.
4. Set **Bend Stiffness** to 0 and leave out turbulence, so the rows not yet pulled keep their loops.
5. Reverse the clip: in the **Nodes** tab select its **Source** card and press **Reverse** under **Speed** (a Blank Clip's right-click menu has no Reverse). Now straight threads are pulled in from outside, row by row, through the loops of the row below.

Playing backwards costs more per frame than forwards, because the simulation runs forwards and resumes from its saved states.

### Form a fabric from straight threads

Set **Start** to **Straight**: every open curve begins as a straight thread of its own length. Feed **Form Time** with the second at which each point should be drawn onto its place: for example **Shape Distance** from the centre × seconds per unit + a delay, so the middle forms first and the fabric grows outward. Use **Pin** None, a **Radius** just below half the space between loops, and some **Turbulence** for waving loose ends. The threads fold into the fabric and slide through its loops while their ends are pulled in.

### Paired entry and exit

**Time Scale** −1 and **Time Offset** 8 play the same eight-second simulation backwards, with all its forces. A forward simulation can unravel the upper edge while a mirrored reverse one forms the lower edge. Hold a shared middle stitch and match the halves there: two simulations do not collide with each other, and reversing alone makes no seamless loop.

### A closed rope under tension

For a knitted ring that is one closed rope: build the stitches, add **Close Curve** before Rod Simulation, then Yarn Profile. Select loop heads and the return with a **Pin** field, give the supports a zero **Pull Direction** and the handles the direction they should be pulled, and set the Pin choice to **None** so only the field selects. Do not bend the ring after the simulation: that changes the picture without moving what collides.

## Controls

### Rope

**Radius** – how thick a rope is for collisions. Match it to the drawn yarn. 0.0005 to 10, default 0.03.

**Segment Length** – how far apart the simulated points are. 0 uses one radius. Longer is faster and coarser; finer detail of the curve rides along, so the output keeps every input point. 0 to 100, default 0.

**Stretch Stiffness** – how little the rope stretches. 0 to 1, default 0.9.

**Bend Stiffness** – how strongly it bends back towards straight. 0 keeps loops as they are, 1 is a stiff wire. 0 to 1, default 0.5.

**Friction** – how much ropes stick where they touch. 0 slides freely, 2 grips hard and jams knots early. 0 to 2, default 0.3.

**Damping** – how quickly motion calms down. 0 to 20, default 0.5.

**Substeps** – calculation steps per frame. More is steadier and slower. 1 to 64, default 16.

### Time

**Pre-roll** – seconds the ropes move before the clip starts. 0 to 30, default 0.5.

**Time Scale** – how fast the simulation clock runs against the clip. Negative plays it backwards. −4 to 4, default 1.

**Time Offset** – shifts the simulation clock, in seconds. Times below zero hold the starting state. −600 to 600, default 0.

### Pins and pulling

**Pin** – which points stay held: **None**, **Curve starts** or **Curve ends** (both ends of every open curve). A connected **Pin** field also holds every point where it is above 0.5, also on closed rings. Default Curve ends.

**Pull** – how far the held points move, in scene units. Negative moves them the other way. −100 to 100, default 0.

**Pull Time** – seconds the pull takes. 0.01 to 60, default 2.

**Pull Motion** – **Ease in/out** starts and stops softly, **Constant speed** moves evenly for a steady series of releases, **Out and back** moves the pins out and home again and again. Default Ease in/out.

**Pull Hold** – with Out and back, seconds the pins wait at full extension. 0 to 60, default 0.

**Pull Pause** – with Out and back, seconds they rest at home before the next cycle. 0 to 60, default 0.

The inputs **Pull Start** (seconds, per point; 0 when unconnected) and **Pull Direction** (a direction per point) refine the pull. Without Pull Direction, open curves pull outward along their ends and pins on closed rings stay where they are; a zero direction keeps a pin still. Pull Direction must not depend on time.

### Floor

**Floor** – **None** or **Floor plane**, a flat floor that catches falling ropes. Default None.

**Floor Height** – where the floor is. −1,000 to 1,000, default −1.

### Forming

**Start** – **Incoming curves** starts from the shapes as they are; **Straight** lays every open curve out straight first, to be formed into its shape. Default Incoming curves.

**Form Ease** – with Straight: seconds over which each point's pull towards its place fades in, from its **Form Time**. 0.01 to 30, default 0.5.

The rope controls cannot be keyframed. Keyframing something before the simulation, such as the shape's size, starts it again from the beginning.

## Knitting studies

Two nodes come from a study of four yarns knitting through each other. Both are starting points for close-ups of knitting, not a knitting machine.

### Knit Passage Study

Replays a finished simulation of four closed yarns drawing loops through each other, 33.8 seconds long. Before and after that it holds its first and last state. The [Four-Yarn Knit Ring](./Weave-Presets.md#four-yarn-knit-ring) preset is built on it.

**Playback Seconds** – how long one pass of the study lasts; longer plays it slower. 1 to 600, default 33.8.

**Time Scale** – how fast it runs against the clip. Negative plays it backwards. −20 to 20, default 1.

**Time Offset** – shifts its start, in seconds. −600 to 600, default 0.

**Patch Travel Turns** – how far the knitting patch travels round the ring during one pass. −10 to 10, default 1.

**Follow Patch** – **Follow patch** turns the rings so the knitting stays in view, while you can still orbit the camera; **Fixed view** keeps the rings still and shows the patch travel. Default Follow patch.

### Knit Cycle Guides (experimental)

Closed yarn rings on a cylinder with soft guides that draw loops through each other while the ropes really collide. Connect its **Curves** to both **Curves** and **Cycle Guide** of one Rod Simulation. Look at the real motion before you speed it up: guides fight with stretch, bend and contact, and a bad setup stalls or distorts instead of knitting.

**Threads** – how many closed yarns. 2 to 32, default 4.

**Stitches per Turn** – how many loops fit round the ring. 8 to 64, default 24.

**Points per Stitch** – how smooth each loop is. 8 to 64, default 32.

**Ring Radius** – the size of the rings. 0.01 to 10, default 0.85.

**Thread Spacing** – the distance between the yarns. 0.001 to 1, default 0.138.

**Loop Height** – how tall a loop is. 0 to 1, default 0.118.

**Crossing Depth** – how far yarns pass in front of and behind each other where they cross. 0 to 1, default 0.07.

**Loop Fold** – how wide the loops open. 0 to 3, default 1.495.

**Patch Turns** – the share of the ring where knitting happens. 0.05 to 0.6, default 0.18.

**Entry Turns** – how long, as a share of the ring, loops take to form on entry. 0.01 to 0.3, default 0.04.

**Exit Turns** – the same for loops opening on exit. 0.01 to 0.3, default 0.06.

**Seconds per Stitch** – how fast the yarn moves on, one stitch per this many seconds. Shorter is faster and riskier. 0.2 to 20, default 1.5.

**Guide Strength** – how hard the guides pull the yarn into shape. Too strong fights the collisions, too weak lets loops fail. 0 to 100, default 24.

## Limits

- One simulation holds up to 16,384 rope points and 4,096 curves; denser input is made coarser by itself. A whole woven cloth needs a long Segment Length.
- Collisions are checked in small steps, not proven: when pins force an impossible path, ropes can still pass through each other.
- Ropes do not collide with cloth or with another Rod Simulation.
- The simulation stops after ten minutes of clip time and holds its last state.
- Small ropes show their motion on the node cards; larger ones show *Rest curves* there while the preview simulates them.

## Technical details

The solver works in small steps, 60 per second, and saves exact states every half second, so scrubbing back gives the same frame on the same computer. When only Yarn Profile and simple Set Position nodes follow it, it runs on the GPU; otherwise on the CPU, within about 2 % of a radius of each other. How it works: [Curve graphs: inside](./Node-Curve-Internals.md#curve-graphs-weave) and [Weave internals](./Weave-Internals.md).
