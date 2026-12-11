[Back to Flock clips](./Flock-Clips.md)

# Sculptures, liquid and light

A swarm can also be a surface: half a million grains that lie as a sheet of colour, fold slowly in a white gallery box and cast shadows on its walls. The two sculpture presets start you there; the same nodes make a picture out of particles or a liquid that pours.

<figure class="docs-shot docs-clip">
<video src="assets/flock/terracotta-sculpture.mp4" poster="assets/flock/terracotta-sculpture.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The Terracotta Sculpture on black: a cream and orange sheet of grains folds slowly inside a lit white box, with soft shadows on the back wall"></video>
<figcaption>Terracotta Sculpture at its default settings, seconds 4 to 9.</figcaption>
</figure>

## Try it

1. Right-click empty space on a video track and choose **Add Layer → Generators → Flock: Terracotta Sculpture** (or **Lilac Sculpture**).
2. Wait for **Preparing simulation** to finish, then press play. The sheet starts calm and develops its folds over the first seconds.
3. In **Properties → Flock**, raise **Flow Strength** for wilder folds or change the four **Pigment** colours.

**Tip:** a sculpture is heavy for the graphics card. For smooth playback, run **Precompute** under **Simulation status** once: [Smooth playback](./Flock-Clips.md#smooth-playback-precompute).

## The sculpture card

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![Properties, Flock of a Terracotta Sculpture clip with the sections Motion, Surface, Lighting and Pigment: Flow Strength and Fold Frequency under Motion, Sub-particles under Surface, Shadow Strength under Lighting and the four pigment colours from deep red-brown to light sand](assets/flock/flock-sculpture-card.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 893" aria-hidden="true" focusable="false">
<defs><marker id="flock-sculpture-card-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M34 76 L118 76" marker-end="url(#flock-sculpture-card-arrow)" />
<circle class="docs-shot-number" cx="34" cy="76" r="18" /><text x="34" y="76" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M34 117 L118 117" marker-end="url(#flock-sculpture-card-arrow)" />
<circle class="docs-shot-number" cx="34" cy="117" r="18" /><text x="34" y="117" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M23 434 L107 434" marker-end="url(#flock-sculpture-card-arrow)" />
<circle class="docs-shot-number" cx="23" cy="434" r="18" /><text x="23" y="434" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M34 626 L118 626" marker-end="url(#flock-sculpture-card-arrow)" />
<circle class="docs-shot-number" cx="34" cy="626" r="18" /><text x="34" y="626" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M34 738 L118 738" marker-end="url(#flock-sculpture-card-arrow)" />
<circle class="docs-shot-number" cx="34" cy="738" r="18" /><text x="34" y="738" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Flow Strength. 2 — Fold Frequency. 3 — Sub-particles. 4 — Shadow Strength. 5 — Color 1 of the pigment.</figcaption>
</figure>

Both sculptures show the same rows; only the colours differ. The sections come in this order.

### Local Flows

Six slow currents, each over its own part of the sheet: **Flow 1 Strength** to **Flow 6 Strength**. Where they overlap their folds add up, so the crests do not come in a regular rhythm. 0 and up, default 60 each.

### Motion

**Flow Strength** – how hard the slow main current folds the sheet. Low values let it sag and breathe; high values throw up tall crests. 0 and up, default 20.

**Fold Frequency** – how large the folds are. Smaller values give a few broad waves, larger ones many small creases. 0 and up, default 0.012.

**Flow Evolution** – how fast the current itself changes. 0 and up, default 0.045, a slow drift.

**Rest Pull** – how strongly every grain springs back to its place in the sheet. 0 lets the sheet drift apart; higher values keep it close to a flat canvas. 0 to 50, default 0.45.

**Damping** – how quickly motion calms down, like thick air. 0 to 20, default 1.4.

**Pre-roll** – seconds the sheet moves before the clip starts. At 0 the first frame is calm and flat. 0 to 30 s, default 0 s.

### Surface

**Simulated Particles** – how many grains move: 524 288 at first. More gives a finer surface and costs memory and time; a new value starts the sculpture again. 1 to 4 194 304.

**Sub-particles** – extra grains drawn between the moving ones. They only fill the surface, they do not move on their own, so they are cheap. 1 to 16, default 16. The editor draws at most about one and a half points per pixel of the picture, so in a small preview fewer of them appear than in a 4K export.

**Grain Size** – the size of each grain in pixels of a 1080p picture; in 4K a grain is twice as wide. 0 to 200, default 6.

### Lighting

**Ambient** – how bright the shadowed parts stay. 0 to 1, default 0.62.

**Shadow Strength** – how dark the shadows of the grains are on each other and on the walls. 0 to 1, default 0.6.

### Pigment

**Color 1** to **Color 4** – the four colours spread over the sheet in broad regions. Terracotta goes from deep red-brown to cream; Lilac from dark plum to pale pink.

## How it is built

A sculpture is a swarm without flocking rules: a sheet, currents that fold it, a calm liquid that gives it weight, and a lit room. Open its nodes to see:

### A sheet: the Grid emitter

The **Emitter** with **Shape** Grid lays the particles out as a flat canvas in rows and columns that follow its **Size**. **Grid Jitter** (0 to 1 of a cell, default 0.6) moves every particle a little off its cell, so a dense sheet does not shimmer against the pixels of the screen.

### Folds: Curl Flow, Home Pull and Drag

**Curl Flow** – a current in which neighbours move together, so a sheet folds instead of clumping. **Strength**, **Frequency** and **Evolution** as in the card; **Detail** (0 to 1) adds finer creases. **Field Center** and **Field Radius** limit it to one area with a soft edge (0: everywhere); **Noise Offset** makes two flows different, so several can overlap.

**Home Pull** springs every particle back to its place in the grid (with other emitter shapes: to the emitter's centre), and **Drag** calms the motion. Together with Curl Flow they let the canvas breathe around its rest shape.

### A picture as pigment

Points and Instances can take their colours from a picture: set **Color Mode** to Image and choose a **Pigment Image** on the node. On a Grid emitter each particle gets one pixel of the picture, row by row from the top, so the image stays readable while the sheet moves. Other shapes give each particle a random pixel that it keeps.

**Relief** on Points (−200 to 200, default 0) lifts each point out of the sheet by the brightness of the Pigment Image, so the picture becomes a landscape.

### Room, light and shadow

**Room** draws a white gallery box with an open front: back wall, floor, ceiling and sides, with a flat **Frame** around the opening so particles can spill out past its edge. **Center** and **Size** place it, **Wall Color** and **Corner Shade** (the soft darkening where walls meet) colour it.

The Room also sets the light: **Light Direction**, **Ambient** and **Shadow Strength**, and **Shadows** on or off (default on). Points with **Shading** Lit become small lit spheres that cast and receive shadows; Instances and the walls receive them too. Without a Room or lit points, Instances keep a fixed light of their own.

### Liquid: APIC Fluid

**APIC Fluid** turns the particles into a liquid in a box: it keeps its volume, falls with **Gravity** (default 0, −120, 0) and swirls. **Domain Center** and **Domain Size** set the box; the walls are solid. **Cell Size** (0.5 to 100, default 6) sets the detail: smaller is finer and much slower. **Pressure Iterations** (1 to 200, default 12) sets how exactly the volume is kept. **Affine Strength** (0 to 1, default 1) keeps small swirls alive; 0 makes the liquid thicker and calmer. **Separation** (default 0.15) and **Particle Spacing** (default 0.1) push crowded particles apart, **Position Jitter** (default 0.002) breaks up straight bands.

The sculptures already contain an APIC Fluid with very weak gravity (0, −8, 0), so the sheet settles slowly. Other forces still act on the liquid: Curl Flow stirs it. Bypass Home Pull and raise **Gravity** for a free liquid that pours.

**Remix:** in the Terracotta Sculpture, set **Color Mode** of the Points node to Image and choose one of your pictures as **Pigment Image**: the folding sheet carries your picture.

## Limits

- A sculpture of half a million particles needs a strong graphics card. On a slow one the preview falls behind the playhead; the export still calculates every step.
- The liquid grid has at most 256 cells per side and about 2 million cells. Particles of a liquid do not collide with each other.
- These are particle approximations of a surface and a liquid, not a closed liquid surface: there is no viscosity and no surface mesh.
- With **Path Traced**, lit points render as real spheres; Sprite Softness and Opacity Variance only apply in Raster.

## Technical details

- Changing the liquid's domain, Cell Size or pressure steps rebuilds it and calculates it again from the start.
- Simulated Particles beyond what the graphics card can hold shows **Unsupported** with the reason.
- How the liquid, the shadows and the point drawing work: [Flock internals](./Flock-Internals.md).
