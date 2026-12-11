# Weave

Weave makes threads in 3D: woven cloth, knots, knitted fabric, ropes that fall and pull tight, and soft creatures of yarn. You build them from small curve nodes in the Nodes tab, and Weave draws every fibre, lit, above your clip.

<figure class="docs-shot docs-clip docs-shot--float-right">
<video src="./assets/effects/clips/weave.mp4" poster="./assets/effects/clips/weave.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="Weave on black at its default settings: grey wool threads are pulled in one by one, first the upright warps, then the wefts row by row, until a woven sheet hangs turned towards the camera and breathes in a light wind"></video>
<figcaption>The Weave effect at its default settings: a net that weaves itself in.</figcaption>
</figure>

The quickest way in is the **Weave** effect (*Effects → 3D & Particles → Weave*): a ready net or a knitted jellyfish with a few controls on its card. Its own page explains them: [Weave effect](./effects/weave.md). This page and the ones it leads to are about what is inside: the nodes, and what you can build with them.

- **Shapes** – a woven grid, a knot, a knitted row or a knitted ball.
- **Motion** – threads that pull themselves in, wobble, circulate or hang in the wind.
- **Ropes** – threads that fall, collide, rub and tighten into knots.
- **Look** – plies, fibres, stray hairs and real fibre materials such as wool or silk.

**Tip:** put Weave on a black **Blank Clip** for a picture of its own, or on footage as a veil. Around the threads the clip shows through.

<div class="docs-float-end"></div>

## Try it: a knitted ring

<figure class="docs-shot docs-clip">
<video src="assets/weave/weave-add-copy.mp4" poster="assets/weave/weave-add-copy.webp" width="1280" height="556" autoplay muted loop playsinline preload="none" aria-label="Screen recording: a black Blank Clip is selected; in the Nodes tab beside the preview the pointer opens Effect presets and presses Add copy beside Endless Knit Band under Weave presets, and a band of tan knitted yarn appears in the preview"></video>
<figcaption>1 — Effect presets: the library of ready effects. 2 — Weave presets: built-in node setups. 3 — Add copy: puts an editable copy on the selected clip.</figcaption>
</figure>

1. Put a **Blank Clip** on the timeline and select it.
2. Open the **Nodes** tab and choose **Effect presets** at the top.
3. Under **Weave presets**, press **Add copy** beside **Endless Knit Band**.

Four rings of yarn turn slowly; at the front they fold into knitted loops and open again as they leave the knitting window. Every card of it can be changed: [Weave presets](./Weave-Presets.md).

## How a Weave graph works

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 220" role="img" aria-labelledby="weave-flow-title">
<title id="weave-flow-title">Curves flow from a shape node through modifiers and the yarn nodes into Strand Render and the scene; number nodes feed the modifiers once per point</title>
<defs><marker id="weave-flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="30" width="140" height="64" rx="6" />
<text x="80" y="56" text-anchor="middle">Shape</text>
<text x="80" y="78" text-anchor="middle" class="docs-diagram-muted">Knot, Knit, Weave Pattern</text>
<rect class="docs-diagram-clip" x="180" y="30" width="140" height="64" rx="6" />
<text x="250" y="56" text-anchor="middle">Modifiers</text>
<text x="250" y="78" text-anchor="middle" class="docs-diagram-muted">move, pull, simulate</text>
<rect class="docs-diagram-clip" x="350" y="30" width="140" height="64" rx="6" />
<text x="420" y="56" text-anchor="middle">Yarn</text>
<text x="420" y="78" text-anchor="middle" class="docs-diagram-muted">plies, fibres, material</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="520" y="30" width="110" height="64" rx="6" />
<text x="575" y="56" text-anchor="middle">Strand</text>
<text x="575" y="78" text-anchor="middle">Render</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="660" y="30" width="90" height="64" rx="6" />
<text x="705" y="66" text-anchor="middle">Scene</text>
<path d="M150 62 L178 62" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-flow-arrow)" />
<path d="M320 62 L348 62" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-flow-arrow)" />
<path d="M490 62 L518 62" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-flow-arrow)" />
<path d="M630 62 L658 62" stroke="currentColor" stroke-width="1.5" marker-end="url(#weave-flow-arrow)" />
<rect class="docs-diagram-lane" x="180" y="150" width="310" height="56" rx="6" />
<text x="335" y="174" text-anchor="middle">Numbers per point</text>
<text x="335" y="194" text-anchor="middle" class="docs-diagram-muted">Noise, Curve Info, Clip Time, Math</text>
<path d="M250 150 L250 96" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#weave-flow-arrow)" />
<path d="M420 150 L420 96" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#weave-flow-arrow)" />
<text x="10" y="20" class="docs-diagram-muted">curves</text>
</svg>
<figcaption>Curves run from left to right. Number nodes below are worked out once for every point of a curve, like a picture effect works on every pixel.</figcaption>
</figure>

A Weave graph is a chain of **curves**: lines made of points. A **shape** node makes them, **modifiers** move, pull or simulate them, the **yarn** nodes give them thickness, plies and fibres, and **Strand Render** draws them into the 3D scene. Number nodes such as **Noise** or **Curve Info** plug into a modifier and give each point its own value, so one Noise can make every thread wander differently.

Most of these nodes are general: they work on any curves, not only on cloth. Only **Weave Pattern** is made for weaving.

To animate a value from the graph, select a **Value** card and tick **Effects tab** in its inspector: the value appears on the clip's Weave card in the **Effects** tab, where you can keyframe it ([Keyframe nodes](./Node-Keyframes.md)). Each folder of nodes has a **Byp** button that switches it off without losing its cables or values.

## Time

Weave runs in the time of its clip. Trimming or splitting the clip continues the motion instead of starting it again, and a reversed clip plays it backwards. Scrubbing, playback and export show the same frame for the same moment. For an export that loops seamlessly, make the clip as long as a whole cycle.

## Find your way

| I want to… | Page |
|---|---|
| use the Weave effect and its presets | [Weave effect](./effects/weave.md) |
| make a weave, a knot or knitted fabric | [Knots, knits and fabric](./Weave-Shapes.md) |
| make threads move, wobble or circulate | [Moving threads](./Weave-Motion.md) |
| let ropes fall, collide and tighten | [Rope simulation](./Weave-Ropes.md) |
| change yarn, fibres, colour and light | [Yarn, fibres and light](./Weave-Look.md) |
| put tracking cards on the threads | [Scan labels](./Weave-Scan-Labels.md) |
| let particles peel off the yarn | [Particle wake](./Weave-Particle-Wake.md) |
| start from a ready node setup | [Weave presets](./Weave-Presets.md) |

## Limits

- Weave follows a constant clip speed, but not speed keyframes.
- Cloth does not collide with itself or with ropes. Ropes do not collide with ropes of another Rod Simulation.
- Very large graphs can take a moment to prepare: the preview shows **Preparing 3D scene** meanwhile.

## Technical details

A graph holds up to 65,536 curves with 1,048,576 points together, and up to 256 fibres per yarn. The threads are an extra 3D layer above the clip, with the clip's transform, opacity and blend mode. Preview and export use the same geometry and the same renderer. Node contracts: [Curve graphs: inside](./Node-Curve-Internals.md#curve-graphs-weave). For developers: [Weave internals](./Weave-Internals.md).
