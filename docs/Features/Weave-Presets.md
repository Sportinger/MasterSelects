# Weave presets

Four ready node setups for [Weave](./Weave.md), from a knitting study to a swimming jellyfish of yarn. Each one lands on your clip as an editable copy: change any card, or start your own piece from it.

<!-- picture pending: kind=doc-clip-loop; shows=the four Weave presets on black in a 2 × 2 grid, in sync: Four-Yarn Knit Ring, Endless Knit Band, Wave Strands (still) and Jellyfish — Video Reconstruction, each labelled with its name; callouts=none; state=four Blank Clips each with one preset added by Add copy, default values, 6 s from the clip start; caption=The four Weave presets at their defaults. -->

## Add one

<!-- picture pending: kind=editor-shot; shows=the Nodes tab with Effect presets open: Save a copy, the Weave presets section with its four entries and Add copy buttons, Saved effects below; callouts=1 Effect presets, 2 Weave presets, 3 Add copy, 4 Save effect copy; state=a Blank Clip selected, Nodes tab open, Effect presets opened from the toolbar; caption=1 — Effect presets: opens the library. 2 — Weave presets: the built-in setups. 3 — Add copy: puts one on the selected clip. 4 — Save effect copy: keeps your own version. -->

1. Select a clip in the timeline. A black **Blank Clip** suits most of them; a transparent one works too.
2. Open the **Nodes** tab and choose **Effect presets** at the top.
3. Under **Weave presets**, press **Add copy** beside the one you want.

Every copy is independent: its values and nodes belong to that clip only. The built-in presets stay available even after the browser's storage is cleared. Clip length, transform and the 3D camera stay as they are in your project; orbit the camera to see the piece from all sides.

**Keep your own version:** select the changed Weave, type a name under **Save a copy** and press **Save effect copy**. It appears under **Saved effects** in this browser, for all your projects. More: [Adding nodes](./Node-Adding.md#save-your-own-effects).

## Four-Yarn Knit Ring

Four closed ropes of warm cotton, with a patch at the front where they knit through each other, loop by loop, over 33.8 seconds. Before and after, it holds its first and last state. It is built on **Knit Passage Study**: [Rope simulation](./Weave-Ropes.md#knit-passage-study) explains its controls.

## Endless Knit Band

Four rings of yarn that turn for ever: at the front they fold into knitted loops and open again as they leave the knitting window, one full turn every 20 seconds. It is a **Knit Sphere** narrowed to a band ([Knots, knits and fabric](./Weave-Shapes.md#knit-sphere)) and loops seamlessly.

## Wave Strands

Eight horizontal strands whose waves alternate up and down, with a gentler, longer sway in depth: a still shape, built only from math nodes. A good graph to learn from: open its **Wave Offset** folder to see how Curve Info, Sine and Combine shape every point.

## Jellyfish — Video Reconstruction

A creature of thirteen closed cream-coloured yarn courses: a round knitted face at the front and long, irregular loops of yarn behind it. The yarn circulates through the knitted face, the body pulses, and the loose loops curl and drift. It is modelled on front and side views of a recorded yarn sculpture.

Its controls appear in the clip's **Effects** tab, grouped like the folders in the Nodes tab.

<!-- picture pending: kind=editor-shot; shows=the Effects tab with the Jellyfish — Video Reconstruction Weave card: the sections Closed Knit Body, Tail Shape, Loose Returns, Jellyfish Pulse, Return Curls, Soft Head & Yarn Motion and Return Length with their sliders; callouts=1 Yarn Circulation (turns/s), 2 Tail Inset, 3 Pulse Strength, 4 Curl Strength, 5 Return Length; state=a Blank Clip with the Jellyfish preset added, Properties → Effects open, all sections expanded; caption=1 — Yarn Circulation: the yarn's travel through the face. 2 — Tail Inset: draws the loops in. 3 — Pulse Strength. 4 — Curl Strength. 5 — Return Length: stretches the loops. -->

### Closed Knit Body

**Yarn Circulation (turns/s)** – how fast the yarn travels round the courses, folding into the knitted face and opening again behind it. 0 stops it, negative reverses it. −0.2 to 0.2, default 0.05.

**Body Length** – how long the body is. 0.5 to 3, default 1.5.

### Tail Shape

**Tail Inset** – draws the loose loops inward right behind the face, strongest at the front shoulders, for a narrower body with a rounded cap. 0 keeps the round body. 0 to 0.85, default 0.45.

### Loose Returns

**Irregularity** – small, plain unevenness that travels towards the tail; much weaker at the knitted face. 0 to 1, default 0.04.

**Return Flow (units/s)** – how fast that unevenness travels. Negative reverses, 0 stops it. −2 to 2, default 0.4.

### Jellyfish Pulse

**Pulse Rate (Hz)** – pulses per second. With the defaults, pulse and circulation repeat together every 20 seconds. 0 to 2, default 0.4.

**Pulse Strength** – how strongly the face contracts; the wave then runs back through the loops at full strength. 0 switches it off. 0 to 0.6, default 0.4.

### Return Curls

Swirls on the loose loops: on one side they travel away from the face, on the other side towards it, matching the yarn's circulation. The knitted face is left out.

**Curl Strength** – how far the swirls push the yarn. 0 to 0.5, default 0.18.

**Curl Detail** – higher makes smaller swirls. 0.5 to 8, default 3.5.

**Curl Evolution (turns/s)** – how fast the swirls change shape. 0 freezes their shape. 0 to 0.5, default 0.08.

### Soft Head & Yarn Motion

**Head Wobble** – a gentle wobble over the knitted face. 0 to 0.15, default 0.035.

**Tail Soft Noise** – broad, soft bends in the loose loops, different for each course. 0 to 0.3, default 0.075.

**Soft Motion** – how fast these two move. 0 to 0.5, default 0.15.

### Return Length

**Return Length** – stretches only the loose loops behind the face, after all other motion, so the face keeps its shape. 1 is the shorter original. 1 to 3, default 1.5.

All of this is procedural motion: no collisions and no simulation, so every moment can be scrubbed to directly. The curl swirls are **Curl Noise (Evolving)** node groups you can open and reuse ([Moving threads](./Weave-Motion.md#shape-with-numbers)).

## The Weave effect's own presets

The Weave effect card has presets of its own (Burlap, Red Sail, Nest, Qualle) in its **Preset** row. They set the card's controls instead of adding a new node setup: [Weave effect](./effects/weave.md#presets).

## Technical details

The four setups ship with the editor and are added through the same path as saved effects. The jellyfish is a new reconstruction, not the original graph of the recording. Developers: [Weave internals](./Weave-Internals.md).
