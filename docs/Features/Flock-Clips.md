# Flock clips

A swarm that moves by itself in 3D: birds, fish, krill, sparks, a network of points or a slowly folding sheet of colour. You pick a starting swarm, then change it with a few sliders or rebuild it node by node. The swarm is the **Flocking** effect, so any clip can carry one.

## Try it

<!-- picture pending: kind=editor-shot; shows=the editor with a Flocking swarm (Krill Cloud) on a black clip in the preview, the clip selected on the timeline and the Flocking card open in Properties → Effects; callouts=1 Preset, 2 Open Nodes, 3 Population, 4 Time & Quality; state=a new project, Add Layer → Generators → Flock: Krill Cloud on video track 1, playhead at 3 s, clip selected, Properties → Effects open; caption=1 — Preset: the kind of swarm. 2 — Open Nodes: the swarm as nodes. 3 — Population. 4 — Time & Quality. -->

1. Right-click empty space on a video track and choose **Add Layer → Generators → Flock: Free Swarm**. A 10 second clip with a swarm appears.
2. Press play. The swarm starts as a ball and unfolds.
3. In **Properties → Effects**, open the **Preset** list on the Flocking card and pick **Krill Cloud**.
4. Drag **Population**, **Cohesion** or **Speed** and watch the swarm change.
5. Press **Open Nodes** on the card to see how the swarm is built.

**Tip:** the swarm needs about two seconds to form. To have it ready on the first frame, set **Warm-up** under **Time & Quality** to 3 s.

## Flocking is an effect

The swarm is the effect **Flocking** under **Effects → 3D & Particles**. It works on every clip: a video, a picture, text or an empty clip. The clip's own picture stays underneath, and the swarm flies above it in 3D, with the clip's position, scale and rotation. On a black clip you see the swarm alone.

- **Add Layer → Generators → Flock: …** makes an empty clip that already carries the effect, one entry for each starting swarm.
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

**The card** in **Properties → Effects** shows the values that matter most for the swarm you picked. **Add** under **More controls** puts any other value of the swarm into the card.

**The nodes.** **Open Nodes** shows the swarm in the Nodes tab, as the green **Flocking** group of the clip. There you add, connect and remove the parts of the swarm: where the particles start, what steers them, how they are drawn. Both places change the same swarm. How the nodes work: [Build a swarm with nodes](./Flock-Nodes.md).

The card names the preset the swarm came from, also after you changed it. **Own graph** means the swarm does not come from one of the presets.

## Keyframes

Swarm values take keyframes like any other value: use the keyframe button beside a row. A swarm counts time from its own start, not from the timeline. So:

- after a split, the second half flies on where the first one stopped;
- trimming or slipping the clip does not move the swarm's keyframes;
- a speed change or reverse plays the whole swarm faster, slower or backwards.

**Population**, **Step rate**, **Warm-up** and other values that change the swarm's structure cannot be keyframed: they rebuild the swarm from its start. To let a swarm thin out or grow, keyframe the Emitter's **Active Fraction** instead (add it with **Add**).

## Move it in the preview

<!-- picture pending: kind=doc-clip-operation; shows=dragging the attractor handle of a swarm in the preview while the swarm follows it, then nudging it with an arrow key; callouts=; state=a clip with Flock: Vortex selected, Properties → Effects open, playhead at 4 s, preview at Fit; caption=Drag a handle to move the centre of a force. The dashed outline shows the boundary the swarm stays in. -->

When the clip is selected and playback stops, the preview shows small handles on the swarm's centres: where particles are born, the centre of an attractor, a vortex, a cluster, an obstacle, a path or the boundary. On a locked track they stay hidden. Drag one to move it; paths and boundaries show as dashed outlines. The arrow keys move a selected handle sideways and up, **Page Up** and **Page Down** move it in depth, **Shift** makes the steps larger. Each drag is one undo step. With keyframes on that position, the drag sets a keyframe at the playhead. The handles belong to the preview's overlays: they hide with the overlay button, and right-clicking that button lets you switch off **Flock guides** alone.

## Smooth playback: precompute

The swarm is calculated step by step from the clip's start. A jump far into the clip makes the preview catch up first; it shows **Preparing simulation** with a progress bar until the swarm is there.

<!-- picture pending: kind=editor-shot; shows=the Flocking card scrolled down to Time & Quality and the opened Simulation status section with Status, Host, Particles, Steps, Range, Persist for reopen and the three buttons; callouts=1 Step rate, 2 Warm-up, 3 Loop, 4 Precompute, 5 Persist for reopen; state=a clip with Flock: Free Swarm, Simulation status unfolded after a finished precompute; caption=1 — Step rate. 2 — Warm-up. 3 — Loop. 4 — Precompute calculates a range ahead. 5 — Persist for reopen keeps it after a reload. -->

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
