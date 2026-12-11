# Moving threads

These nodes make the threads of a [Weave](./Weave.md) graph move: pull them in one by one, let them wander, send yarn round a closed path, keep them from crossing, or hang them on cloth in the wind. All of them run in the time of the clip, so scrubbing and export show the same frame for the same moment.

<figure class="docs-shot docs-clip">
<video src="assets/effects/clips/weave.mp4" poster="assets/effects/clips/weave.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The Weave effect at its defaults on black: grey wool threads are pulled in one by one, first the upright warps, then the wefts row by row, until the woven sheet hangs and moves in a light wind"></video>
<figcaption>Thread Along pulls the threads in, Cloth Sheet and Surface Bind hang them in the wind.</figcaption>
</figure>

**Tip:** most motion starts from a clock. **Clip Time** gives the seconds since the clip started; multiply it to set a speed, as the Weave effect does for **Weave Speed**.

## Clocks

### Clip Time

Gives the seconds of the clip: 0 where the clip starts, counting on across a split. Cloth and ropes run on the same clock. It has no controls.

### Motion Time

A clock that eases: it starts at rest, speeds up to normal speed, runs, and slows to rest again before its end. Connect it only where motion should ease, for example to the **Motion Seconds** input of [Knit Sphere](./Weave-Shapes.md#knit-sphere) or [Closed Curve Flow](#closed-curve-flow); everything else keeps its own timing.

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 210" role="img" aria-labelledby="motion-time-title">
<title id="motion-time-title">Speed of Motion Time over the clip: it rises from zero during Acceleration, stays at normal speed, falls back to zero during Deceleration and stays still after Duration</title>
<rect class="docs-diagram-lane" x="40" y="30" width="560" height="130" />
<path d="M40 150 C 100 150, 110 50, 160 50 L 440 50 C 490 50, 500 150, 560 150 L 600 150" fill="none" stroke="currentColor" stroke-width="2.5" />
<path class="docs-diagram-playhead" d="M160 30 L160 160" stroke-dasharray="4 4" />
<path class="docs-diagram-playhead" d="M440 30 L440 160" stroke-dasharray="4 4" />
<path class="docs-diagram-playhead" d="M560 30 L560 160" stroke-dasharray="4 4" />
<text x="100" y="182" text-anchor="middle">Acceleration</text>
<text x="500" y="182" text-anchor="middle">Deceleration</text>
<text x="560" y="202" text-anchor="middle">Duration</text>
<text x="300" y="44" text-anchor="middle" class="docs-diagram-muted">normal speed</text>
<text x="34" y="155" text-anchor="end" class="docs-diagram-muted">0</text>
<text x="34" y="55" text-anchor="end" class="docs-diagram-muted">1</text>
</svg>
<figcaption>How fast Motion Time runs over the clip. After Duration it stands still.</figcaption>
</figure>

It has two outputs. **Motion Seconds** is the eased time itself. **Loop Phase (0–1)** runs from 0 to 1 over the whole Duration with the same easing: multiply it by a whole number of turns for a path that ends where it starts.

**Duration** – how long the whole move lasts, in seconds. After it, the clock stands still. 0.001 to 36,000, default 59.

**Acceleration** – seconds from rest to normal speed. 0 to 36,000, default 5.

**Deceleration** – seconds from normal speed back to rest, at the end of Duration. Acceleration and Deceleration together must fit within Duration. 0 to 36,000, default 5.

**Final Stillness** – how gently the motion comes to rest. 1 slows evenly; 2 to 4 reach near-rest earlier and linger there, with the same stopping time. Whole numbers 1 to 4, default 1.

**Minimum Speed** – a share of normal speed that remains at the start and the end, so the motion never quite stops. 0 rests fully, 0.005 keeps half a percent, 1 switches the easing off. Loop Phase still ends exactly at 1. 0 to 1, default 0.

**Turn Start (-1 off)** – the second at which Motion Seconds turns smoothly round and runs backwards. −1 switches it off. Loop Phase keeps running forwards. −1 to 36,000, default −1.

**Turn Duration** – how long the turn takes: speed passes through zero in its middle. The turn must end within Duration. 0.001 to 36,000, default 1.

Wrong combinations, such as overlapping Acceleration and Deceleration, show as an error on the card. The clock sets how far a value travels, not the speed in the picture: on a curve that changes its length the yarn can still move faster or slower.

## Thread Along

Pulls every thread in along its own path, behind a tip that lifts off and settles with a damped swing, as if someone were threading it by hand.

<figure class="docs-shot docs-clip">
<video src="assets/weave/weave-thread-along-trail.mp4" poster="assets/weave/weave-thread-along-trail.webp" width="800" height="600" autoplay muted loop playsinline preload="none" aria-label="A small knitted patch of six by four stitches forming row by row on black, while the unused rest of each thread streams in from above"></video>
<figcaption>Thread Along with Ahead set to Trail: the unused yarn streams in from outside.</figcaption>
</figure>

**Progress** – how far the threads are pulled in, from 0 (none) to 1 (all). Keyframe it, or connect a clock; connected per point, each part of a curve can have its own. 0 to 1, default 1.

**Stagger** – how much later each following thread starts, in curve order. 0 pulls all at once, 0.5 lets them follow one another, 0.99 strictly one after the other. 0 to 0.99, default 0.5.

**Lift** – how high the tip rises off the fabric. 0 to 10, default 0.06.

**Lift Length** – how long the lifted part behind the tip is. 0.001 to 100, default 0.2.

**Settle** – how quickly the swing behind the tip dies down. Higher settles sooner. 0 to 20, default 1.2.

**Ahead** – what the thread does in front of the tip. **Hide** leaves it invisible, **Trail** lets it stream straight from the tip like yarn from a spool. Default Hide.

**Trail Direction** – with Trail, where the loose thread comes from. A direction in X, Y and Z; default 0, 1, 0.5 (from above and in front).

Thread Along moves threads along their paths without collisions, so a trailing thread can pass through finished loops. For threads that really slide through each other, use a [Rod Simulation](./Weave-Ropes.md#form-a-fabric-from-straight-threads).

## Shape with numbers

**Set Position** moves each point of a curve. A connected **Position** replaces the point; a connected **Offset** is added to it. Both are worked out once for every point, so the nodes plugged into them decide the shape.

These nodes deliver the numbers:

- **Position** – where the current point is.
- **Curve Info** – **Curve Param** runs from 0 to 1 along each curve; **Point Index** and **Strand Index** count from 0; **Point Count** and **Strand Count** give the totals. Use Strand Index for a different value per thread.
- **Noise** – smooth random values between −Amplitude and +Amplitude. **Frequency** sets the size of the bumps (0 to 1,000, default 2), **Amplitude** their strength (−100 to 100, default 1), **Octaves** the finer layers (1 to 6, default 3), **Seed** an independent pattern (0 to 9,999, default 0).
- **Shape Distance** – how far a point is from a **Sphere** (the default), **Cube** or horizontal **Plane**: negative inside, positive outside. **Center** and **Size** (0 to 100, default 0.5) place it. The Weave effect's Reveal grows the net with it.
- **Ramp** – maps a value through a smooth curve of three keys (**Key 1 In** / **Key 1 Out** to **Key 3 In** / **Key 3 Out**); beyond the first or last key it holds that key. Each value runs from −100 to 100; the default keys (−0.1 → 1, 0 → 1, 0.1 → 0) make a soft step from 1 down to 0.
- **Curl Noise** – a swirling 3D direction, like smoke or water, from **Position**, **Detail (higher = smaller swirls)** and **Strength**. Plug its **Vector** into Set Position's Offset. A Detail of 1 to 4 gives broad swirls, 8 small ones; Strength is how far, in scene units, the swirls push the yarn. Animate Position to move through the swirls. **Curl Noise (Evolving)** adds **Evolution (turns)**, which changes the swirls' shape instead of sliding them along. Both are node groups you can open and change.
- The usual **Math** and **Vector** nodes (Add, Multiply, Sine, Split, Combine…) work here as in picture graphs.

**Remix:** for threads that wave, feed Curve Param × 6 + Clip Time into a **Sine** and plug it into the Y of a Combine into Set Position's Offset.

## Closed Curve Flow

Sends yarn round and round a closed path, such as a knitted ring, while the path itself stays in place. Colours along the yarn travel with it. It needs closed curves (whose last point repeats the first).

**Flow Units** – **Turns (point indices)** measures travel in whole turns of the curve's points; **Curve Distance** measures it in real length, so loops of different size and uneven spacing move at the same speed. Default **Turns (point indices)**.

**Travel per Second** – how fast the yarn moves: turns or units per second. Negative runs backwards. −10 to 10, default 0.05.

**Travel Offset** – shifts the yarn along the path; keyframe it for exact placement. −1,000 to 1,000, default 0.

Its **Motion Seconds** input takes another clock, such as Motion Time. A useful chain: a still Knit Sphere, **Curve Contact** to relax it, Closed Curve Flow, then other motion, Yarn Profile and a final Curve Contact.

## Curve Contact

Pushes threads apart where they overlap after other motion. Put it after everything that moves the points, and after Yarn Profile when the yarn changes thickness.

**Contact Radius** – how thick a thread counts. Cover the whole yarn with its fibres and a little extra. 0.0005 to 10, default 0.02.

**Strength** – how much of the correction is applied: 0 switches it off completely, 1 applies all of it. Keyframe it, or connect one value or clock, to let threads touch only part of the time; values per point are refused. 0 to 1, default 1.

**Iterations** – how often it tries. Raise it when crowded knots still overlap. 1 to 128, default 24.

**Correction Smoothing** – spreads each push along the thread, so stitches keep their shape. 0 to 1, default 0.35.

It works one frame at a time: it does not keep the yarn's length, adds no friction and cannot stop a thread from jumping through another between two frames. Flyaway hairs do not take part. Up to 16,384 points.

## Wind Cloth

**Cloth Sheet** simulates a flat piece of cloth; **Surface Bind** lays curves drawn on the flat sheet onto the moving cloth. Together they make the Weave effect's net billow in the wind.

Connect force nodes to the Cloth Sheet's **Forces** input (**Wind**, **Gravity**, **Turbulence**) and **Drag**. The cloth reads their values; cables into their own inputs are refused, so they cannot be driven by other nodes.

**Columns** and **Rows** – how fine the cloth is simulated. Finer bends more softly and costs more. 2 to 128, default 40 × 27.

**Width** and **Height** – the size of the sheet. Match it to the curves you bind. 0.001 to 100, default 2.4 × 1.6.

**Pin** – which part stays in place: **None**, **Top edge**, **Left edge**, **Top corners** or **All corners** (a sail). Default Top edge.

**Stretch Stiffness** – how little the cloth stretches. 0 to 1, default 0.9.

**Bend Stiffness** – how much it resists folding. Low folds like silk, high like canvas. 0 to 1, default 0.6.

**Damping** – how quickly motion calms down. 0 to 20, default 0.3.

**Substeps** – calculation steps per frame. More is steadier and slower. 1 to 32, default 6.

**Pre-roll** – seconds the cloth moves before the clip starts, so it does not begin flat and still. 0 to 30, default 2.

**Turn (°)** – turns the finished sheet about its upright axis without changing how it moves, so wind towards the camera shows as a sideways bow. −180 to 180 degrees, default 0.

**Surface Bind** has one control: **Height Scale** – how strongly the curves' own depth (such as the crimp of a weave) stands off the cloth. 0 to 10, default 1.

The cloth controls cannot be keyframed. Keyframes on Wind strength build up physically; keyframes on other force values make the cloth calculate again from the clip start. The cloth does not collide with itself or with ropes.

## Limits

- Clip speed keyframes are not followed; a constant clip speed is.
- Curve Contact and Closed Curve Flow do not keep yarn length.
- Simulations stop after ten minutes of clip time and hold their last state.

## Technical details

Clocks use the clip's source time. Cloth runs 60 steps per second with exact checkpoints every half second, so scrubbing back and forth gives the same positions on the same computer. A jump far ahead blocks rendering briefly while the cloth catches up. Moving fields after a shape node run on the GPU when they can, otherwise on the CPU, with the same result. Details: [Weave internals](./Weave-Internals.md) and [Curve graphs: inside](./Node-Curve-Internals.md#curve-graphs-weave).
