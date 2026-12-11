# Particle wake

**Curve Particle Wake** lets fine particles peel off the yarn of a [Weave](./Weave.md) graph in pulses and drift away in soft, curling trails, like dust or plankton behind a swimming creature. The particles live in the 3D scene: they are hidden behind the threads and pass in front of them.

<figure class="docs-shot docs-clip">
<video src="assets/weave/weave-particle-wake.mp4" poster="assets/weave/weave-particle-wake.webp" width="900" height="506" autoplay muted loop playsinline preload="none" aria-label="The knitted jellyfish pulsing on black; with each pulse it contracts and sheds a cloud of fine white particles around its bell, which fades before the next pulse"></video>
<figcaption>Curve Particle Wake on the jellyfish preset, Pulse Phase fed from its pulse: each pulse sheds particles that drift away (Particles 30,000, Opacity 1, Pixel Size 2).</figcaption>
</figure>

**Use it for:** a trail behind moving yarn · dust that breathes with a pulse · a living, underwater feel.

- **Particles** – how many particles at most.
- **Pulse Phase (turns)** – each whole turn sheds one wave of them.
- **Curl Amount** – how much they swirl while drifting.

**Tip:** feed **Pulse Phase** with the same running count of turns that moves the yarn, so the particles leave exactly with each wave. Without a connected phase the wake sheds once and then stays empty.

## Add it

Insert **Curve Particle Wake** right before **Strand Render**: curves in, curves out. One wake per Strand Render. Switching the node off removes only the particles. Every number control can be keyframed or driven by a single node value. To fade the wake in or out, animate **Opacity**; **Pulse Rate (Hz)** 0 removes the whole wake at once.

## Controls

The groups below are this page's own; in the node's inspector the controls stand in one list.

### Particles

**Particles** – how many particles exist at most. 1 to 262,144, default 6,000.

**Opacity** – how strong they are. In pixel mode it thins them out instead of dimming each one. 0 to 1, default 0.5.

**Particle Radius** – the size of a round particle in scene units. 0.0001 to 0.1, default 0.003.

**Pixel Size (0 = world)** – 1 to 4 draws crisp square dots of that many pixels, whatever the distance; 0 draws round dots of Particle Radius. Whole numbers 0 to 4, default 0.

**Light Intensity** – how bright they glow; they add light. 0 to 32, default 1.

**Color** – their colour. Default a warm white.

**Lifetime (s)** – how long a particle lives, but never longer than one pulse; each particle lives 70 to 100 % of it. 0.1 to 10 seconds, default 2.

**Seed** – picks another random pattern. 0 to 99,999, default 41.

### Drift

**Motion Inheritance** – how much of the yarn's own movement a particle takes along at birth. 0 lets it stop where it was born; 1 throws it on like the yarn. 0 to 2, default 0.65.

**Drift Speed** – a gentle push along −Z (away from the viewer, in the graph's own directions) and a weak steady current that way. 0 to 2, default 0.18.

**Drift Damping** – how quickly that push fades. Higher stops them sooner. 0.01 to 10, default 1.2.

**Curl Amount** – how much the particles swirl, like water. 0 to 2, default 0.12.

**Curl Rate** – how fast the swirls change. 0 to 5, default 0.8.

**Surface Offset** – how far outside the yarn particles are born. 0 to 1, default 0.015.

### Vortices

**Stroke Vortex Strength** – small rolling eddies at each pulse that peel sideways off the yarn and drift outward as they fade. 0 switches them off. 0 to 3, default 0.

**Stroke Vortex Radius** – how large the eddies are. 0.005 to 2, default 0.16.

**Stroke Vortex Decay** – how quickly they die down. 0.01 to 8, default 1.2.

### Pulses

**Pulse Phase (turns)** – starts the pulses: every time it passes a whole turn, the yarn sheds one wave of particles. Connect the running count of turns that drives the yarn's wave. −1,000,000 to 1,000,000, default 0.

**Pulse Rate (Hz)** – how many turns per second that phase advances; set it to the speed of the yarn's wave. It also limits how long particles live. 0 removes the wake. 0 to 10, default 0.4.

**Wave Delay**, **Wave Origin** and **Wave Length Scale** – match the pulse to a wave that travels along the yarn: how much later it arrives further back (0 to 30, default 3.2), where along the depth it starts (−10 to 10, default 0.8) and how its length is scaled (0.001 to 1,000, default 1). Use the values of the wave that moves the yarn.

## Limits

- It is a drawn wake, not a fluid: no pressure and no collisions with the yarn or each other.
- During playback each particle keeps its own path. A jump in time, playing backwards or a gap over half a second starts the particles again from the current shape, so a scrubbed frame can differ from one played up to.
- Particles have no blur of their own; the camera's depth of field still softens them.

## Technical details

The particles are simulated on the GPU, born from the yarn's final positions without reading them back, and kept apart per layer and per preview. Preview and export draw the same pass; in a path traced scene the wake is laid over the traced picture. Developers: [Weave internals](./Weave-Internals.md#scan-labels-and-particle-wake).
