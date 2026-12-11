[Back to Flock clips](./Flock-Clips.md)

# Build a swarm with nodes

Every swarm is a small chain of nodes: one places the particles, a few steer them, one moves them step by step and one or more draw them. Open it with **Open Nodes** in **Properties → Flock** of a Flock clip, or on the Flocking card. You find it in the Nodes tab as the green **Flocking** group of the clip.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 170" role="img" aria-labelledby="flock-chain-title">
<title id="flock-chain-title">The swarm chain: Emitter, then forces through Compose Behavior and a Boundary into Simulation, then draw nodes into Scene Output</title>
<defs><marker id="flock-chain-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="120" height="40" rx="6"/><text x="70" y="45" text-anchor="middle">Emitter</text>
<rect class="docs-diagram-clip--alt" x="10" y="80" width="120" height="30" rx="6"/><text x="70" y="100" text-anchor="middle">Flock Rules</text>
<rect class="docs-diagram-clip--alt" x="10" y="120" width="120" height="30" rx="6"/><text x="70" y="140" text-anchor="middle">Turbulence</text>
<rect class="docs-diagram-clip--alt" x="170" y="100" width="150" height="40" rx="6"/><text x="245" y="125" text-anchor="middle">Compose Behavior</text>
<rect class="docs-diagram-clip--alt" x="170" y="20" width="150" height="40" rx="6"/><text x="245" y="45" text-anchor="middle">Boundary</text>
<rect class="docs-diagram-clip" x="360" y="55" width="130" height="50" rx="6"/><text x="425" y="85" text-anchor="middle">Simulation</text>
<rect class="docs-diagram-clip" x="530" y="30" width="90" height="34" rx="6"/><text x="575" y="52" text-anchor="middle">Points</text>
<rect class="docs-diagram-clip" x="530" y="96" width="90" height="34" rx="6"/><text x="575" y="118" text-anchor="middle">Trails…</text>
<rect class="docs-diagram-clip" x="650" y="55" width="100" height="50" rx="6"/><text x="700" y="85" text-anchor="middle">Scene Output</text>
<g stroke="currentColor" stroke-width="1.5" fill="none" marker-end="url(#flock-chain-arrow)">
<path d="M130 40 L355 70"/><path d="M130 95 L166 112"/><path d="M130 135 L166 128"/><path d="M320 120 L355 92"/><path d="M320 40 L355 62"/>
<path d="M490 72 L526 50"/><path d="M490 88 L526 112"/><path d="M620 47 L646 70"/><path d="M620 113 L646 92"/>
</g>
</svg>
<figcaption>The swarm flows from left to right: placed, steered, moved, drawn.</figcaption>
</figure>

In the Free Swarm, the **Emitter** places the particles, **Turbulence** and **Flock Rules** steer them, the **Simulation** moves them and **Points** draws them:

<figure class="docs-shot docs-shot--graph">

<div class="docs-shot-stage">

![The Free Swarm opened in the Nodes tab: inside the green Flocking group, Turbulence and Flock Rules feed Compose Behavior; Emitter, Compose Behavior and Boundary feed Simulation, which feeds Points and Scene Output](./assets/effects/graphs/flocking.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 385" aria-hidden="true" focusable="false">
<defs><marker id="flock-nodes-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M482 316 L420 224" marker-end="url(#flock-nodes-arrow)" />
<circle class="docs-shot-number" cx="482" cy="316" r="18" /><text x="482" y="316" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M228 317 L228 274" marker-end="url(#flock-nodes-arrow)" />
<circle class="docs-shot-number" cx="228" cy="317" r="18" /><text x="228" y="317" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M262 22 L262 50" marker-end="url(#flock-nodes-arrow)" />
<circle class="docs-shot-number" cx="262" cy="22" r="18" /><text x="262" y="22" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M509 54 L509 138" marker-end="url(#flock-nodes-arrow)" />
<circle class="docs-shot-number" cx="509" cy="54" r="18" /><text x="509" y="54" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M649 62 L649 146" marker-end="url(#flock-nodes-arrow)" />
<circle class="docs-shot-number" cx="649" cy="62" r="18" /><text x="649" y="62" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>The Free Swarm in the Nodes tab. 1 — Emitter. 2 — Turbulence. 3 — Flock Rules. 4 — Simulation. 5 — Points.</figcaption>
</figure>

## How to change it

- Right-click inside the green group and choose **Add Node**. The swarm's nodes sit in the same categories as all other nodes: **Particles**, **Forces & Physics**, **Logic & Switch**, **Values & Time**, **Math**, **Inputs**, **Color & Mask** and **Output & Render**. A swarm node on a clip without a swarm adds the Flocking effect first.
- Drag from an output to an input. Only fitting ports connect: a force cannot go into a draw node.
- Select a node to edit its values in the inspector. Rarely needed values sit in the folded **Advanced** section at the bottom. The link icon beside a value puts it into the card (Properties → Flock, or the Flocking card), or takes it out again.
- Right-click a node to **Duplicate**, **Bypass Node** or **Delete Node**. The same menu holds **Groups** (insert a group from this clip or a saved group preset) and **Replace Graph** (a built-in preset or a saved graph). Select several, type a name and press **Group** to fold them into one card, or **Save as Preset** to reuse that group in another swarm. **Save Graph as Preset** keeps the whole swarm.
- Each change is one undo step. A cable between ports that do not fit is refused. A swarm left incomplete, for example without its Simulation, keeps its last good picture, and **Diagnostics** on the card names the node.

The swarm uses its own units: the frame of a default camera is about 200 units tall, so a Sphere emitter with **Size** 80 is a ball about four fifths of the picture high (for a Sphere, Size is the radius; for a Box, Line or Grid, the full width). Presets set their own values, so a preset swarm may differ from the defaults named here.

**Tip:** most forces have a **Selection** input. Connect a selection node to it and the force acts only on those particles, for example on one emitter's group.

## Particles

**Emitter** – places the particles. **Count** is how many (1 to 4 194 304, default 4000); a new count starts the swarm again, so it cannot be keyframed. **Shape** is where they start: Sphere, Shell, Box, Disc, Point, Line or Grid; **Center** and **Size** place it. **Birth** Burst puts them all in at once, Stagger lets them appear over **Stagger Time**. **Active Fraction** (0 to 1, default 1) shows only part of them and takes keyframes: the way to let a swarm grow or thin out. **Lifetime** lets particles die and come back after so many seconds (default 0: they live forever). **Initial Speed**, **Group** (0 to 7, for selections and colours) and **Seed** (another random layout) complete it. Up to eight emitters per swarm.

**Merge Emitters** – joins several emitters into one stream for the Simulation.

**Simulation** – moves every particle one small step at a time. It owns **Step Rate** (30, 60 or 120 Hz, default 60), **Max Speed** (default 45) and **Min Speed** (default 8), and **Pace** (0 to 4, default 1), the card's **Speed**: 2 flies twice as fast without changing the swarm's shape, 0 stops it. **Planar (2D)** keeps the swarm flat. **Warm-up** (0 to 30 s) lets it fly before the clip starts. One per swarm.

**Flock Rules** – the three rules of a flock. **Cohesion** steers towards the neighbours, **Separation** keeps a distance, **Alignment** flies their way (each 0 to 10; defaults 1, 1.6 and 1.2). **Neighborhood Radius** (default 12) is how far a particle looks, **Separation Radius** (default 4) how close it lets others come. **Group Interaction** All, Same or Other lets groups flock together or apart. At most two per swarm.

**Cruise Speed** – pulls every particle towards one preferred **Speed** (default 25), so the swarm neither stalls nor races.

**Cluster Anchors** – a few slowly wandering points that gather the swarm into sub-clusters, as in Krill Cloud. **Clusters** 1 to 64 (default 6), **Spread** how far apart they wander, **Wander Speed** how fast.

**Compose Behavior** – adds several forces together. Connect as many as you like.

## Forces & Physics

**Attractor** – pulls particles towards a point, or with **Mode** Repel pushes them away. **Strength** (default 20) and **Radius** (default 150); **Falloff** decides how the pull fades with distance.

**Vortex** – swirls particles around an axis. **Inward Pull** (−5 to 5, default 0.3) draws them towards the axis or flings them out.

**Turbulence** – a slowly changing current that pushes every particle. **Strength** (default 25), **Frequency** (smaller: larger eddies) and **Evolution** (how fast the current changes).

**Curl Flow** – a current in which neighbours move together, so a sheet of particles folds instead of clumping. Made for the sculptures: [Sculptures, liquid and light](./Flock-Sculptures.md#folds-curl-flow-home-pull-and-drag).

**Home Pull** – pulls each particle back to where it started, like a spring. **Stiffness** 0 to 50, default 0.6.

**Drag** – slows everything down, like air or water. **Amount** 0 to 20, default 0.4.

**Wind** – a steady push in one **Direction**, with **Gusts** (0 to 1) that come and go. **Strength** default 10. The same Wind as in Face Cables.

**APIC Fluid** – turns the particles into a liquid in a box: [Liquid](./Flock-Sculptures.md#liquid-apic-fluid).

**Path** – a guide line: Circle, Figure 8, Helix, Line or a curve through four points (Polyline). **Radius**, **Height**, **Turns** and **Rotation** shape it. It does nothing alone; connect it to Follow Path.

**Follow Path** – steers particles along a Path and into a tube around it. **Strength** (default 25), **Tube Radius** (default 18) and **Direction** forward or backward.

**Obstacle** – a sphere, box, capsule or plane that particles fly around and never enter. **Avoid Distance** (default 15) is how early they turn away. Up to 16 per swarm.

**Boundary** – the edge of the swarm's space, a sphere or box. **Mode** Contain pushes particles back softly, Reflect bounces them, Wrap lets them leave on one side and come back on the other, Kill removes them. One per swarm.

## Logic & Switch: selections

A selection picks some particles; connect it to a force or a draw node so that it acts only on them. **Invert** turns each one around.

**Select Group** – the particles of one emitter **Group** (0 to 7).

**Select Fraction** – a steady share of the particles (**Fraction** 0 to 1, default 0.25); **Salt** picks another share of the same size.

**Select Region** – the particles inside a sphere or box.

**Select Speed** – particles between **Min** and **Max** speed.

**Select Age** – particles between **Min** and **Max** seconds old.

**Combine Selections** – joins two selections with And, Or or Xor.

## Values, math and sound

**Value** – one number that you keyframe once and connect to several inputs.

**Math** – combines two numbers: add, subtract, multiply, divide, min, max, power, abs or sin.

**Remap** – maps a range to another range, with a **Curve** (linear, smooth, ease in, ease out).

**Oscillator** – a number that swings over time: sine, triangle, saw, square or noise. **Frequency** default 0.25 Hz.

**Time** – the swarm's own time in seconds, scaled and offset.

**Audio Level** – the loudness of an audio clip on the timeline at the swarm's current moment: 0 for silence (−60 dB and below), 1 at full level, times **Gain**. Pick the **Audio Clip**; **Gain**, **Floor** and **Smoothing** (0 to 2 s, default 0.1 s) shape the response, **Time Offset** shifts it. Connect it to a **Strength** to let the music push the swarm. The clip's loudness is measured on first use; until then the node gives the Floor value and says so, then the swarm is calculated again.

**Palette** – four colours that draw nodes spread over the swarm by **Mapping**: by group, by particle, by position in space, by speed or by age. Connect it to a draw node and set that node's **Color Mode** to Palette.

## Output & Render: drawing the swarm

Points, Instances, Neighbor Links, Curves, Endpoint Glyphs and Velocity Vectors have **Color**, **Opacity** and **Blend**: Additive adds light where particles crowd, Alpha lays them over each other, Opaque draws solid bodies with depth. **Color Mode** colours by a fixed colour, the Palette, speed, age, group or crowding; which of these a node offers differs per node.

**Points** – a dot per particle. **Shape** Dot, Soft, Square, Ring or Star; **Size** (0 to 200, default 4) in pixels of a 1080p picture or, with **Size Mode** World, in swarm units so near points look bigger; **Size Variance** makes them uneven. **Sprite Softness**, **Sprite Opacity Variance** and **Sprite Motion Blur** (0 to 0.15 s, a streak along the flight) soften the look. **Sub-particles**, **Shading** Lit, **Relief** and the **Image** colour mode are for sculptures: [Sculptures, liquid and light](./Flock-Sculptures.md).

**Instances** – a small body per particle that turns along its flight: Krill, Fish, Arrow, Tetra, Cube, Sphere, or **Model**, an imported OBJ, FBX, glTF or GLB file. **Swim Amplitude** and **Swim Frequency** make the bodies wiggle as they swim; **Shading** Lit, Flat or Emissive.

**Neighbor Links** – thin lines between particles that fly close together. **Link Distance** (default 10), **Links Per Particle** (1 to 8, default 2) and **Sample Fraction** (default 0.3, the share of particles that draw links) decide how dense the net gets; **Fade Band** fades long links out.

**Trails** – remembers where some particles have been. **Sample Fraction** (default 0.08) is the share that leaves a trail, **Length (Samples)** (2 to 64, default 24) and **Sample Interval (Steps)** how long the trail is. It draws nothing alone: connect it to Curves or Endpoint Glyphs.

**Curves** – draws the trails as smooth ribbons. **Width**, **Tail Width** (a thinner tail) and **Tail Fade**; **Color Mode** Along fades from Color to **Tail Color**.

**Endpoint Glyphs** – small technical markers at particles or at the head or tail of a trail: dot, ring, square, cube, cross or diamond.

**Velocity Vectors** – a short stroke per particle that shows where it flies (**Mode** Velocity) or where it points (Heading).

**Room** – a white gallery box with a light: [Room, light and shadow](./Flock-Sculptures.md#room-light-and-shadow).

**Scene Output** – collects every draw node into the 3D scene. One per swarm; a draw node that is not connected to it shows nothing.

**Remix:** in the Free Swarm, add **Trails** and **Curves**, connect Simulation → Trails → Curves → Scene Output and set Curves' **Color Mode** to Along: a few hundred of the points draw a line behind them that fades from Color to Tail Color.

## Limits

- A swarm needs exactly one Simulation and one Scene Output. Loops between nodes are not allowed; only the Simulation carries a swarm from one step to the next.
- Values that change the swarm's structure rebuild it from its start and cannot be keyframed: for example Count, Shape, Birth, Step Rate, Warm-up, Group, Seed, Neighbors Sampled, the Trails settings and the APIC Fluid's domain, cell size and pressure steps. Their keyframe button is switched off.
- Links and trails have caps, so they never stall the graphics card: at most 262 144 links and 65 536 trails of 64 samples.
- Swarms of different clips do not see each other.

## Technical details

- Units: 100 swarm units are one unit of the 3D scene; the default camera frame is two scene units tall.
- Keyframes of node values count in the swarm's own time: [Keyframes](./Flock-Clips.md#keyframes).
- A node from a newer version of the editor is kept and reported, never dropped.
- Graph rules, node contracts and the AI tools: [Flock internals](./Flock-Internals.md).
