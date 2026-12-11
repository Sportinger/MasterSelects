# Scan labels

**Curve Scan Labels** puts floating outline cards into the 3D scene of a [Weave](./Weave.md) graph, each tied to a point of the yarn by a leader line and a tracking ring, with changing readouts like a scanner analysing the object. The rings stay on the moving yarn; the cards drift, lag behind the camera and look for free space around the threads.

<!-- picture pending: kind=doc-clip-loop; shows=a slowly turning knitted jellyfish with six outline cards on both sides, leader lines and small rings on the yarn, the cards drifting and the readouts changing; callouts=none; state=Jellyfish — Video Reconstruction preset on a black Blank Clip with Curve Scan Labels inserted before Strand Render, Card Style Mixed, camera keyframed in a slow orbit; caption=Curve Scan Labels with six cards in Mixed style on the jellyfish preset, while the camera orbits. -->

**Use it for:** a technical, analysing look over yarn sculptures · readouts that name parts of a moving object · titles that appear on cards in the scene.

- **Cards** – how many cards.
- **Camera Follow (s)** – how far the cards lag behind a moving camera.
- **Scan Labels** – the headings the cards cycle through.
- **Avoid Curves** – how strongly cards keep clear of the threads.

**Tip:** the cards follow the camera's movement, so they come alive in a camera move. A still camera gives still cards.

## Add it

Insert **Curve Scan Labels** right before **Strand Render**: cable the curves in from the node before and out into Strand Render. The cards read the final position of the yarn, after every motion and simulation. Switching the node off (bypass) removes only the cards; the threads stay.

The cards are flat 3D planes: objects in front of them hide them, and they stay sharp when the threads get a Glow. Every number control can be keyframed or driven by a single node value; values that differ per point are refused with a message. Settings that do not fit together, such as too many tall cards for the frame, show as an error on the node card.

## Controls

The groups below are this page's own, to make the long list easier to read; in the node's inspector the controls stand in one list.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Nodes tab inside the Jellyfish — Video Reconstruction Weave group, with the Curve Scan Labels card selected; its inspector at the right starts the one long list of controls with Cards, Opacity, Camera Follow (s), Camera Distance and Card Width](assets/weave/weave-scan-labels-inspector.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 967" aria-hidden="true" focusable="false">
<defs><marker id="weave-scan-labels-inspector-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M602 255 L686 255" marker-end="url(#weave-scan-labels-inspector-arrow)" />
<circle class="docs-shot-number" cx="602" cy="255" r="18" /><text x="602" y="255" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M602 307 L686 307" marker-end="url(#weave-scan-labels-inspector-arrow)" />
<circle class="docs-shot-number" cx="602" cy="307" r="18" /><text x="602" y="307" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M602 360 L686 360" marker-end="url(#weave-scan-labels-inspector-arrow)" />
<circle class="docs-shot-number" cx="602" cy="360" r="18" /><text x="602" y="360" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M602 568 L686 568" marker-end="url(#weave-scan-labels-inspector-arrow)" />
<circle class="docs-shot-number" cx="602" cy="568" r="18" /><text x="602" y="568" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Cards: how many. 2 — Opacity: how strong the cards are. 3 — Camera Follow (s): the lag behind the camera. 4 — Card Width: the size of a card.</figcaption>
</figure>

### Cards and lines

**Cards** – how many cards. They take turns left and right of the object. Whole numbers 1 to 12, default 6.

**Card Style** – **Uniform** draws all cards alike. **Mixed shapes and fonts** mixes rectangles, ovals, circles and squares, three typefaces and different sizes, with headings that type in; on about one card in four a changing word turns bold red (a graphic accent, not a real alarm). Default Uniform.

**Color** – the colour of cards, text and lines. Default a pale grey-green.

**Opacity** – how strong the cards are. 0 to 1, default 0.72.

**Card Width** and **Card Height** – the size of a card. Width 0.05 to 1, default 0.43; height 0.03 to 0.5, default 0.13.

**Size Variation** – with Mixed, how much card sizes differ. 0 to 1, default 0.4.

**Line Width (px)** – the base thickness of all lines, in pixels. 0.25 to 8, default 1.2.

**Leader Line Weight** – thickens only the leader lines. 0.5 to 8, default 1.

**Marker Line Weight** – thickens only the tracking rings. 0.5 to 8, default 1.

**Marker Radius (px)** – the size of the tracking rings. 1 to 40 pixels, default 6.

**Tracking Ring Color** – the colour of the rings, separate from the cards. Default the same pale grey-green.

**Tracking Glow** – a soft coloured halo around rings and leaders; the text stays sharp. 0 switches it off. 0 to 1, default 0.

**Scan Labels** – the headings, separated by `|`, each 1 to 20 plain letters, digits or signs, together at most 160 characters. Each card shows the next heading every time it appears. Default `FIBER TRACK|FLOW SCAN|LOOP ANALYSIS|MOTION FIELD|YARN SIGNAL|STRUCTURE`.

### Where the cards float

**Camera Distance** – how far in front of the camera the cards float. 0.1 to 1,000, default 5.

**Side Position** – how far out to the sides the cards sit. 0 to 1.5, default 0.74.

**Preferred Row Spacing** – the space between cards above each other, fitted to the frame. 0 to 1, default 0.48.

**Camera Follow (s)** – how many seconds the cards lag behind the camera's movement. They catch up when the camera settles. Keyframe it down to let them catch up during a move. 0 to 2, default 0.22.

**Floating Motion** – how much the cards drift, sway and tilt on their own. 0 to 2, default 0.65.

**Floating Speed** – how fast that drift runs, without changing how far. 0 holds them still. 0 to 2, default 1.

**Avoid Curves** – how strongly cards look for free space around the threads, anywhere in the frame. It is a wish, not a guarantee: when space is scarce, cards overlap the object or each other, and crowded cards move back a little and look smaller. 0 to 1, default 1.

**Window Rotation (deg)** – lets each card turn away from the camera now and then, up to this angle, and back to face it. 0 to 45 degrees, default 0.

**Added Roll (deg)** – tilts all floating cards; keyframe it to echo a turn of the object. Locked cards ignore it. −180 to 180 degrees, default 0.

**Depth Spread** – places cards in front of and behind each other, so they differ in size and move with parallax. 0 to 0.6, default 0.

**Depth Travel** – lets cards move slowly towards and away from the camera. Depth Spread and Depth Travel together may be at most 0.8. 0 to 0.6, default 0.

### Which yarn they track

**First Strand** – the thread the first card tracks, counted from 0. Whole numbers 0 to 65,535, default 0.

**Strand Step** – how many threads further each next card looks. Counting wraps round. 0 to 65,535, default 2.

**First Curve Position** – where along its thread the first card points, from 0 (start) to 1 (end). 0 to 1, default 0.08.

**Curve Position Step** – how much further along each next card points. 0 to 1, default 0.145.

**Anchor Overrides** – exact targets for single cards, as `card:strand@position` separated by `|`, for example `0:4@0.18 | 10:2@0.6`. Cards and threads count from 0; the position runs from 0 to 1 along the yarn and moves with it. Each card at most once, cards 0 to 11. Default empty.

**Directional Tracking Focus** – slides the rings of the first cards towards one end of their thread, such as its top or its front. Animate it in and out gently. 0 to 1, default 0.

**Focused Tracking Cards** – how many cards the focus moves. 0 to 12, default 6.

**Focus Axis (X Y Z -X -Y -Z)** – the direction of the focus: 0 = +X, 1 = +Y, 2 = +Z, 3 = −X, 4 = −Y, 5 = −Z. Default 2 (towards the viewer).

The rings sit on the visible surface of the yarn, not hidden inside it. The X/Y/Z readouts show the real position of the point.

### When they appear

**Scan Cycle (s)** – how long one appearance and the pause after it last together. 1 to 60 seconds, default 8.

**Visible Cycle Fraction** – the share of that cycle a card is visible. 0.25 to 1, default 0.72.

**Intro / Outro (s)** – how long a card takes to appear: ring, then leader, then outline and text. It leaves the same way backwards. Short appearances shorten it. 0.05 to 0.5 seconds, default 0.45.

**Opening Build-up (s)** – the first card appears at once, the others follow at shorter and shorter intervals over this time. 0 spreads them evenly. 0 to 30, default 0.

**Lifetime Variation** – lets each appearance and pause last a different, random time, and shuffles the opening order. 0 to 1, default 0.

**Appearance Seed** – picks another random order. 0 to 9,999, default 0.

**Amber Opening Rings** – how many of the first cards show amber rings during their first appearance. 0 to 12, default 0.

**Tracking Hold Start (s)** and **Tracking Hold End (s)** – a time window in which the first **Held Tracking Cards** stay fully visible, without their pauses. 0 to 36,000, default 0 (off).

**Held Tracking Cards** – how many cards the hold keeps. 0 to 12, default 0.

**Held Material Anchors** – exact targets for the held cards during their whole appearance across the hold, in the same `card:strand@position` form as Anchor Overrides. During the hold these cards stay inside the frame and move nearer the camera, so the yarn does not hide them. Default empty.

### Text

**Font Size Variation** – how much text sizes differ from card to card. With Mixed and Text Cues, one or two words per card also turn bold and up to 18 % larger. 0 to 1, default 0.

**Brief Bold Flashes** – one short bold flash of the heading in each appearance; the value sets how strongly it shows. 0 to 1, default 0.

**Changing Readouts** – every few seconds, headings and status words scramble briefly and settle on a new word; the value sets how long the scramble lasts, up to a quarter second. Some cards never change, and coordinates keep their real values. 0 to 1, default 0.

**Intro Titles** – large headlines on the first two cards that appear, decoding letter by letter and switching through language variants: `|` separates the two cards, `>` the variants, for example `KUNST? > ART > कला | KANN WEG. > CAN GO. > À JETER.`. Up to eight variants per card of up to 32 characters, at most 512 characters in all, any script; shown in capitals. Each variant decodes in about 0.4 seconds and holds about a second. Empty shows ordinary readouts.

**Intro Card Scale** – how much larger these first cards are. 1 to 2, default 1.4.

**Intro Camera Distance** – how much nearer the camera they float: 1 keeps the normal distance, lower brings them closer. 0.5 to 1, default 0.78.

**Intro Text Depth** – how far the headline floats in front of its card. 0 to 0.1, default 0.02.

**Intro Text Motion** – slow 3D drift of the headline on its own. 0 to 1, default 0.4.

**Intro Text Opacity** – how strong the headline is. 0 to 1, default 1.

**Text Cues (JSON)** – your own text on the cards at set times. A list of cues, each with `start` and `end` in seconds and `panels`: each panel exactly four lines of up to 20 plain characters. A cue may add up to two `headlines`, each a `text` of up to 32 characters in any script with a `header` and `footer` line:

```json
[{ "start": 0, "end": 5,
   "panels": [["STATUS", "FIRST LINE", "SECOND LINE", "THIRD LINE"]],
   "headlines": [{ "text": "A question?", "header": "OBSERVER", "footer": "LIVE" }] }]
```

Each cue holds 1 to 12 panels and no more headlines than there are Cards. Cues must be in order and must not overlap; between them the ordinary readouts return. With fewer panels than cards, panels repeat. Up to 64 cues and 32,768 characters. Cue text does not keep a card visible: choose its lifetime or a tracking hold so the reader has time. Intro Titles keep priority until they finish.

### Glitches and echoes

**Window Glitch Wave** – every 12 seconds a three-second wave runs diagonally across the frame from top right to bottom left: card outlines warp and split into colours, letters jump and leader lines bend into loops, then each card recovers within one or two seconds. Rings and threads stay untouched. 0 to 1, default 0.

**Window Echoes** – now and then a card leaves 6 to 20 faded copies of itself along the depth for a few seconds. 0 to 1, default 0.

### Camera locks

A lock docks a card in a corner of the frame for a few seconds (each lock takes the next corner; Appearance Seed changes the order). It docks in half a second and releases in 0.7 seconds, with a closing padlock and fast-scrolling text, then releases it back to its floating place.

**Camera Locks** – how many single locks happen. 0 to 16, default 0.

**First Camera Lock (s)** – when the first lock should start. 0 to 36,000, default 10.

**Camera Lock Interval (s)** – the time between locks. 6 to 120, default 18.

**Camera Lock Hold (s)** – how long a card stays docked. 2 to 3, default 2.5.

A lock uses a card that is visible long enough anyway. If none is, the lock is skipped and the log says how many are missing: make the cards visible longer.

**Early Camera Locks** – up to three extra locks within their own window, before the regular ones. 0 to 3, default 0.

**Early Locks Start (s)** and **Early Locks End (s)** – that window. It must fit the holds, docking and gaps. 0 to 36,000, defaults 5 and 13.

**Locked Cards per Side** – docks a stack of up to three cards in each lower corner at once. It needs at least twice as many Cards. 0 to 3, default 0.

**Stack Lock Start (s)** and **Stack Lock End (s)** – when the stack docks and releases; at least 1.5 seconds apart. Single locks that fall into this time are skipped. 0 to 36,000, defaults 13 and 21.

**Stack Card Delay (s)** – docks and releases each card of the stack this much later than the one before, alternating left and right. 0 to 3, default 0.

### Released threads

For yarn that comes loose, for example ropes pulled out of a fabric one by one.

**Released Tracking Blend** – moves cards from their normal threads to the threads that have been released. 0 to 1, default 0.

**Released Curve Fraction** – how far the release has come, as a share of all threads in order. Drive it from the same value that releases the yarn. 0 to 1, default 0.

**Released Pool Margin** – waits a little behind the release front, so barely started threads are not picked too early. 0 to 0.9, default 0.

**Released Tracker Share** – the share of cards that follows released threads; the others stay on the last threads still attached. 0 to 1, default 0.85.

**Detached Section Focus** – points the ring at the part of a released thread furthest from the rest. 0 to 1, default 0.

Cards on released threads flicker red and orange once their thread is really apart.

**Warning Text Groups** – adds up to six groups of large red exclamation marks to cards on released threads, more as the release goes on. 0 to 6, default 0.

### Final target

Sends every ring, one card after another, to one point of the yarn at the end.

**Final Target Start (s)** – when the first card starts moving. 0 to 36,000, default 0.

**Final Target Hold End (s)** – until when the cards stay on the target. Later than Start switches the feature on; the hold must fit all delays and travel. 0 to 36,000, default 0.

**Final Target Card Delay (s)** – how much later each next card follows. 0 to 5, default 0.35.

**Final Target Travel (s)** – how long each ring takes to get there. 0.05 to 5, default 0.6.

**Final Target Strand** – the thread of the target. 0 to 65,535, default 0.

**Final Material Position** – where along that thread: 0 is its start, 1 its end, and values beyond wrap round in both directions. Connect the value that moves a coloured stretch of yarn to keep the ring on it. −100,000 to 100,000, default 0.

**Final Target Color** – the colour a ring takes when it arrives. Default violet.

### Final exit

**Final Exit Start (s)** – when the cards leave for good: each leader pulls back from the yarn to its card, then the card disappears, and none comes back. −1 switches it off. −1 to 36,000, default −1.

**Final Exit Spread (s)** – spreads the cards' exits over time, in a fixed random order. 0 to 5, default 0.25.

**Leader Retraction (s)** – how long a leader takes to pull back. 0.05 to 2, default 0.22.

**Final Card Exit (s)** – how long the card itself takes to go. 0.05 to 2, default 0.3.

## Limits

- Cards seek free space but can overlap each other or the object when space is scarce.
- A ring can point at yarn that is hidden behind other yarn; a held card stays in the frame, its target may not be visible.
- Cards follow an animated camera clip; while you only orbit the edit view, there is no earlier camera motion to lag behind.
- Scan Labels and the lines of text panels accept plain characters only (no umlauts); Intro Titles and cue headlines accept any script.

## Technical details

The cards read the final yarn positions on the GPU; nothing is read back or calculated twice. The layout is worked out from the time alone, so playback, scrubbing backwards and export give the same picture. Glitch waves, echoes and locks are fixed by the time and the seed, not random per playback. Developers: [Weave internals](./Weave-Internals.md#scan-labels-and-particle-wake).
