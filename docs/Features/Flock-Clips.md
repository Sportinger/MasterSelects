# Flock clips

A swarm that moves by itself in 3D: birds, fish, krill, sparks, a network of points or a slowly folding sheet of colour. You pick a starting swarm, then change it with a few sliders or rebuild it node by node. The swarm is the **Flocking** effect, so any clip can carry one.

## Try it

<figure class="docs-shot">

<div class="docs-shot-stage">

![The editor with a Krill Cloud swarm on a Flock clip: orange krill swimming in a dense band on black in the preview with the dashed guides of the swarm, the clip Flock: Krill Cloud selected on video track 1 and Properties, Flock open with Preset, Open Nodes, Population and the sections Behavior, Appearance, Lines, More controls and Time & Quality](assets/flock/flock-clips-editor.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="flock-clips-editor-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M726 71 L810 71" marker-end="url(#flock-clips-editor-arrow)" />
<circle class="docs-shot-number" cx="726" cy="71" r="18" /><text x="726" y="71" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M951 111 L867 111" marker-end="url(#flock-clips-editor-arrow)" />
<circle class="docs-shot-number" cx="951" cy="111" r="18" /><text x="951" y="111" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M723 136 L807 136" marker-end="url(#flock-clips-editor-arrow)" />
<circle class="docs-shot-number" cx="723" cy="136" r="18" /><text x="723" y="136" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M960 403 L876 403" marker-end="url(#flock-clips-editor-arrow)" />
<circle class="docs-shot-number" cx="960" cy="403" r="18" /><text x="960" y="403" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Preset: the kind of swarm. 2 — Open Nodes: the swarm as nodes. 3 — Population. 4 — Time & Quality.</figcaption>
</figure>

1. Right-click empty space on a video track and choose **Add Layer → Generators → Flock: Free Swarm**. A 10 second clip with a swarm appears.
2. Press play. The swarm starts as a ball and unfolds.
3. In **Properties → Flock**, open the **Preset** list and pick **Krill Cloud**.
4. Drag **Population**, **Cohesion** or **Speed** and watch the swarm change.
5. Press **Open Nodes** on the card to see how the swarm is built.

**Tip:** the swarm needs about two seconds to form. To have it ready on the first frame, set **Warm-up** under **Time & Quality** to 3 s.

## Flocking is an effect

The swarm is the effect **Flocking** under **Effects → 3D & Particles**. It works on every clip: a video, a picture, text or an empty clip. The clip's own picture stays underneath, and the swarm flies above it in 3D, with the clip's position, scale and rotation. On a black clip you see the swarm alone.

- **Add Layer → Generators → Flock: …** makes a Flock clip of its own, one entry for each starting swarm. Its **Properties** show only **Flock**, the same controls as the Flocking card, and **Transform**.
- One swarm per clip. Adding Flocking a second time selects the one that is there.
- Switching the effect off hides the swarm. Removing it deletes the swarm and its keyframes.
- Blend mode and opacity in **Properties → Transform** work on the swarm too.

Every control of the card, with clips of what it does: [Flocking](./effects/flocking.md#controls).

## Pick a swarm

<figure class="docs-shot docs-clip">
<video src="./assets/effects/clips/flocking-presets.mp4" poster="./assets/effects/clips/flocking-presets.webp" width="960" height="450" autoplay muted loop playsinline preload="none" aria-label="Five Flocking swarms on black in a grid of three and two, in sync: Free Swarm, a cloud of pale blue points; Krill Cloud, orange krill swimming in clusters; Follow Path, a school tracing a figure eight with fine trails; Technical Network, points joined by blue lines in a flat band; Violet Filaments, a violet cloud with curved filaments and small wire cubes"></video>
<figcaption>The five main swarms on black, in sync.</figcaption>
</figure>

The **Preset** row offers five swarms first and four larger scenes under **More swarms**. A preset builds a whole swarm, so it replaces the one you have in one undo step. If you keyframed values of the swarm, the card asks first, because those keyframes go with it.

| Swarm | Looks like |
|---|---|
| **Free Swarm** | fine pale blue points, like starlings at dusk |
| **Krill Cloud** | orange krill in drifting clusters, with faint lines |
| **Follow Path** | a school that swims a figure eight and leaves trails |
| **Technical Network** | points joined by blue lines, with square markers |
| **Violet Filaments** | a violet cloud with long curved filaments |
| **Vortex** | a swirling shell of points with short strokes |
| **Shrimp Pullback** | one large shrimp inside a huge swarm, for a camera move |
| **Terracotta Sculpture**, **Lilac Sculpture** | a sheet of colour settling in folds inside a lit box |

Each one in detail: [Flocking presets](./effects/flocking.md#presets). The sculptures: [Sculptures, liquid and light](./Flock-Sculptures.md).

## Two places to change it

**The card** (**Properties → Flock** on a Flock clip, the Flocking card in **Properties → Effects** on any other clip) shows the values that matter most for the swarm you picked. **Add** under **More controls** puts any other value of the swarm into the card.

**The nodes.** **Open Nodes** shows the swarm in the Nodes tab, as the green **Flocking** group of the clip. There you add, connect and remove the parts of the swarm: where the particles start, what steers them, how they are drawn. Both places change the same swarm. How the nodes work: [Build a swarm with nodes](./Flock-Nodes.md).

The card names the preset the swarm came from, also after you changed it. **Own graph** means the swarm does not come from one of the presets.

## Keyframes

Swarm values take keyframes like any other value: use the keyframe button beside a row. A swarm counts time from its own start, not from the timeline. So:

- after a split, the second half flies on where the first one stopped;
- trimming or slipping the clip does not move the swarm's keyframes;
- a speed change or reverse plays the whole swarm faster, slower or backwards.

**Population**, **Step rate**, **Warm-up** and other values that change the swarm's structure cannot be keyframed: they rebuild the swarm from its start. To let a swarm thin out or grow, keyframe the Emitter's **Active Fraction** instead (add it with **Add**).

## Move it in the preview

<figure class="docs-shot docs-clip">
<video src="assets/flock/flock-drag-handle.mp4" poster="assets/flock/flock-drag-handle.webp" width="1280" height="712" autoplay muted loop playsinline preload="none" aria-label="Screen recording: in the preview of a Vortex swarm the pointer grabs the Boundary · Center handle and drags it up and to the right; the dashed boundary moves with it and the swirling particles spread toward the new centre"></video>
<figcaption>Drag a handle to move the centre of a force. The dashed outline shows the boundary the swarm stays in.</figcaption>
</figure>

When the clip is selected and playback stops, the preview shows small handles on the swarm's centres: where particles are born, the centre of an attractor, a vortex, a cluster, an obstacle, a path or the boundary. On a locked track they stay hidden. Drag one to move it; paths and boundaries show as dashed outlines. With the keyboard, **Tab** to a handle: the arrow keys move it sideways and up, **Page Up** and **Page Down** move it in depth, **Shift** makes the steps larger. A handle you drag with the mouse does not stay selected for the keys. Each drag is one undo step. With keyframes on that position, the drag sets a keyframe at the playhead. The handles belong to the preview's overlays: they hide with the overlay button, and right-clicking that button lets you switch off **Flock guides** alone.

## Smooth playback: precompute

The swarm is calculated step by step from the clip's start. A jump far into the clip makes the preview catch up first; it shows **Preparing simulation** with a progress bar until the swarm is there.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![Properties, Flock of a Free Swarm clip scrolled down to Time & Quality with Step rate, Warm-up and Loop, and below it the opened Simulation status: Memory, Status Ready, Host GPU compute, Particles, Steps, Neighbors, the Range from 0 to 10 s, Persist for reopen, the buttons Precompute, Cancel and Clear cache, and the Cache line](assets/flock/flock-time-quality.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 692" aria-hidden="true" focusable="false">
<defs><marker id="flock-time-quality-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M32 77 L116 77" marker-end="url(#flock-time-quality-arrow)" />
<circle class="docs-shot-number" cx="32" cy="77" r="18" /><text x="32" y="77" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M32 117 L116 117" marker-end="url(#flock-time-quality-arrow)" />
<circle class="docs-shot-number" cx="32" cy="117" r="18" /><text x="32" y="117" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M32 158 L116 158" marker-end="url(#flock-time-quality-arrow)" />
<circle class="docs-shot-number" cx="32" cy="158" r="18" /><text x="32" y="158" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M32 590 L116 590" marker-end="url(#flock-time-quality-arrow)" />
<circle class="docs-shot-number" cx="32" cy="590" r="18" /><text x="32" y="590" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M46 630 L130 630" marker-end="url(#flock-time-quality-arrow)" />
<circle class="docs-shot-number" cx="46" cy="630" r="18" /><text x="46" y="630" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Step rate. 2 — Warm-up. 3 — Loop. 4 — Persist for reopen keeps it after a reload. 5 — Precompute calculates a range ahead.</figcaption>
</figure>

Under **Time & Quality**:

**Step rate** – how often per second the swarm is calculated. 60 Hz suits most swarms, 30 Hz halves the work for a very large one, 120 Hz keeps fast swarms clean in slow motion. A new value starts the swarm again. 30, 60 or 120 Hz, default 60 Hz.

**Warm-up** – seconds the swarm flies before the clip begins, so it is formed on the first frame. 0 to 30 s, default 0 s.

**Loop** – **Continuous** lets the swarm fly on for the whole clip. **Reset each loop** starts it again every **Loop length** seconds, so each round of a looping projection is the same. Default Continuous; Loop length default 10 s.

The folded **Simulation status** below shows how much graphics memory the swarm needs, its state (for example Compiling, Computing, Ready, Stale, Invalid, Missing asset or Unsupported) and how far it is calculated. Its tools:

**Range** – the part of the clip to calculate ahead, in seconds of the swarm's own time. At first the whole clip.

**Persist for reopen** – keeps the calculated range in the browser, so it is still there after a reload. Off by default.

**Precompute** calculates the range now, **Cancel** stops it, **Clear cache** forgets what was calculated. **Cache** then says whether the stored result still fits the swarm: any change to the swarm's movement makes it **Outdated**.

## Timeline thumbnails

Swarm clips show an icon on the timeline. **Simulated Flock thumbnails** shows small pictures of the swarm instead. They are calculated on your computer's processor and can make heavy scenes, such as the sculptures, stutter. Off by default. The switch is only in the settings of the [Phone editor](./Phone-Editor.md), under **More settings → Performance**; the desktop settings dialog does not show it. Once switched on there, it holds in this browser for the desktop editor too.

## Limits

- One swarm per clip; swarms of different clips do not see each other.
- How many particles run smoothly depends on the graphics card. On a fast desktop card about 40 000 play in real time at 60 Hz and about 100 000 at 30 Hz. Larger swarms, up to 4 194 304 particles per clip, still export correctly, only slower.
- A swarm too large for the graphics card shows **Unsupported** and the reason; it is never shrunk without telling you.
- While the swarm has an error, the preview keeps its last good picture and the card shows a red **Graph invalid** banner. Export is blocked until it is fixed; **Diagnostics** names the nodes.
- Imported models fly as rigid bodies; their own animation is not played.

## Find your way

| I want to… | Page |
|---|---|
| know what every row of the card does | [Flocking](./effects/flocking.md) |
| build or change a swarm node by node | [Build a swarm with nodes](./Flock-Nodes.md) |
| make a folding sculpture, a liquid or light and shadow | [Sculptures, liquid and light](./Flock-Sculptures.md) |
| render the swarm with real light | [Path Tracing](./Path-Tracing.md) |
| learn the Nodes tab | [Nodes](./Node-Workspace.md) |

## Technical details

- The swarm is drawn into the shared 3D scene, with depth against models, planes and splats, and exports through the same path as the preview.
- It runs on the graphics card in fixed steps of its own time, so scrubbing, playback and export show the same swarm at the same moment, also after jumping back.
- A saved clip stores its whole swarm. Later changes to a preset only affect swarms built afterwards.
- **For developers:** [Flock internals](./Flock-Internals.md)
