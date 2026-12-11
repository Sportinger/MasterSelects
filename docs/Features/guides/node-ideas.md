# Node ideas

Three small graphs to rebuild. Each one starts with a clip on the timeline and the **Nodes** tab open on it.

New to nodes? [Build your first node graph](./first-node-graph.md) first.

## A look in three nodes

You have a photo or a film still you like. Ask three questions: how does the light behave, what happens at the edges, where does the eye go? Each answer is one node.

<figure class="docs-shot">

![A rainy neon street runs through Glow, RGB Split and Vignette; the result glows, has colour fringes and dark corners.](../assets/nodes/look-graph.webp)

<figcaption>1 — Glow: the lights bleed into the rain. 2 — RGB Split: thin colour fringes. 3 — Vignette: dark corners lead the eye to the middle.</figcaption>
</figure>

<figure class="docs-shot docs-compare" data-after="Three effects">

![The neon street twice: plain on the left, with the three effects on the right.](../assets/nodes/look-compare.webp)

<figcaption>Left: original. Right: Glow, RGB Split and Vignette at their defaults.</figcaption>
</figure>

1. Right-click the canvas and add **Glow**, **RGB Split** and **Vignette**, each from the row marked **Effects**.
2. Compare the small pictures on the cards. The card where the look goes too far is the one to turn down.

**Remix:** the order matters. Select Vignette and click **Move effect earlier** in the inspector twice: it now comes before Glow, so the lights in the corners glow less.

## A pulse on the beat

The picture jumps a little on every beat and settles again.

<figure class="docs-shot">

![Marker Trigger, Envelope and Remap in a row drive the Scale of a dancer clip; the picture is at its largest, 120 percent.](../assets/nodes/pulse-graph.webp)

<figcaption>1 — Marker Trigger: seconds since the last marker. 2 — Envelope: turns that into a short bump. 3 — Remap: turns the bump into a size. 4 — Scale: the clip grows and shrinks.</figcaption>
</figure>

1. Set a marker on each beat: press **M** at the playhead.
2. Add **Marker Trigger**, **Envelope** and **Remap** from **+ Control**.
3. Connect Marker Trigger to **age** on Envelope, and Envelope to **value** on Remap.
4. On Remap, set **Input** to `0` and `1`, **Output** to `1` and `1.2`. The size now goes from 100 % to 120 %.
5. Select Remap and choose **Scale** under **Connect to**.

<figure class="docs-shot docs-clip">
<video src="../assets/nodes/pulse-loop.mp4" poster="../assets/nodes/pulse-loop.webp" width="800" height="446" autoplay muted loop playsinline preload="none" aria-label="A dancer turns on a stage; twice a second the whole picture jumps a little larger and settles back"></video>
<figcaption>Two markers per second: the picture jumps and settles.</figcaption>
</figure>

**Remix:** connect a second Remap to the opacity, or make **Decay** on the Envelope longer for a softer pulse.

## A figure that walks

A stick figure walks without a single keyframe.

<figure class="docs-shot">

![A Gait Cycle card sends ten cables to the joints of a Stick Figure, which is in mid-step in the preview.](../assets/nodes/walk-graph.webp)

<figcaption>1 — Gait Cycle: works out every joint of a step. 2 — Stick Figure: draws the pose.</figcaption>
</figure>

1. Add a **Blank Clip** from the timeline's add menu and put the [Stick Figure](../effects/stick-figure.md) effect on it.
2. In Properties, open **Motion** on the effect card and click **Walk**. All cables appear at once.
3. Select **Gait Cycle** and raise **Stride** for longer steps.

**Remix:** click **Run** or **Idle** instead, or add a **Jump** at the playhead under **Actions**.

**Go deeper:** [Controls that drive settings](../Node-Parameter-Sources.md) · [Stick figures](../Node-Stick-Figures.md) · [Effect catalog](../effects/index.md)
