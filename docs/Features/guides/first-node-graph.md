# Build your first node graph

You turn a plain video into a moving pattern whose colours drift by themselves. It takes two effects, one control and one cable.

## 1. Open the graph of a clip

Click a video clip in the timeline and open the **Nodes** tab. In the list at the top left, choose **Active**: the tab now shows the clip you click.

<figure class="docs-shot">

![The graph of a fresh clip: Source and Target, joined by cables, beside the untouched harbour video.](../assets/nodes/first-1-clip.webp)

<figcaption>1 — Source: your clip. 2 — Target: where the picture goes back to the timeline. Nothing happens in between yet.</figcaption>
</figure>

## 2. Add two effects

1. Right-click the empty canvas and type `kaleidoscope`. Pick the row marked **Effects**.
2. Do the same with `hue shift`. Again, take the row marked **Effects**: the other hits are building blocks for inside an effect.

Both cards slip into the chain by themselves.

<figure class="docs-shot">

![Kaleidoscope and Hue Shift now sit between Source and Target, and the harbour has become a round pattern.](../assets/nodes/first-2-effects.webp)

<figcaption>1 — Kaleidoscope: folds the picture into a pattern. 2 — Hue Shift: does nothing yet, its Shift is 0.</figcaption>
</figure>

## 3. Give Hue Shift an input

Click the small **+** on the Hue Shift card and choose **Shift**. The card gets a new socket for a number.

<figure class="docs-shot docs-shot--detail">

![The small plus on the Hue Shift card is open and offers the input Shift.](../assets/nodes/first-3-input.webp)

<figcaption>1 — Plus: lists the settings a node can drive.</figcaption>
</figure>

## 4. Plug in an Oscillator

1. Open **+ Control** at the top and choose **Oscillator**. It counts up and down for ever.
2. Drag from its **Value** socket to **Shift**.
3. Keep the Oscillator selected. In the inspector on the right, set **Frequency** to `0.125` and **Amplitude** to `0.5`. No inspector? Click the narrow **‹** handle at the edge.

<figure class="docs-shot">

![The finished graph: the Oscillator feeds Shift, and the blue water of the pattern has turned rust red.](../assets/nodes/first-4-oscillator.webp)

<figcaption>1 — Number cable: the Oscillator moves Shift. 2 — Shift: the new socket.</figcaption>
</figure>

Press play. The colours travel through the whole colour wheel and back, once every eight seconds.

<figure class="docs-shot docs-clip">
<video src="../assets/nodes/first-loop.mp4" poster="../assets/nodes/first-loop.webp" width="800" height="446" autoplay muted loop playsinline preload="none" aria-label="The round harbour pattern turns slowly while its colours drift from blue through rust red and olive green back to blue"></video>
<figcaption>The result over eight seconds.</figcaption>
</figure>

## 5. Look inside

Click the **›** beside the word Kaleidoscope. The card opens and shows the smaller nodes it is made of. The arrow in the header of the opened group closes it again.

<figure class="docs-shot">

![The opened Kaleidoscope: a frame with about ten smaller cards, from Input Frame to Output.](../assets/nodes/first-5-inside.webp)

<figcaption>1 — Input Frame: the picture comes in. 2 — Wedge Fold: the mirror trick. 3 — Output: the pattern leaves.</figcaption>
</figure>

## Change it

| I want to… | Do this |
|---|---|
| slow the colours down | lower **Frequency** to `0.05` |
| stay near the original colours | lower **Amplitude** to `0.1` |
| let the colours wander at random | use **Smooth Noise** instead of the Oscillator |
| switch an effect off for a moment | click **Byp** on its card |
| go back | press Ctrl+Z; every step can be undone |

**Go deeper:** [Node ideas](./node-ideas.md) · [Controls that drive settings](../Node-Parameter-Sources.md) · [The node canvas](../Node-Canvas.md)
