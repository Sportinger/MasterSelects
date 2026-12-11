# The Motion tab

Every control of a motion shape, from top to bottom. Select a Rectangle, Ellipse, Polygon, Star or Path clip and open **Properties → Motion**. Start with [Motion Design](./Motion-Design.md).

Numbers with a keyframe diamond can change over time: [Keyframes](./Keyframes.md). Position, scale, rotation and opacity of the whole shape are in the **Transform** tab, as for any clip.

## Options

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Motion tab of a star clip with a radial replicator, next to the preview with the ring of stars: from top to bottom Property Browser, Shape, Appearances, Templates, Replicator with its Radial and Offset rows, Expressions and Modifiers with one Noise modifier.](./assets/motion/motion-tab.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 884" aria-hidden="true" focusable="false">
<defs><marker id="motion-tab-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M647 64 L731 64" marker-end="url(#motion-tab-arrow)" />
<circle class="docs-shot-number" cx="647" cy="64" r="18" /><text x="647" y="64" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M647 95 L731 95" marker-end="url(#motion-tab-arrow)" />
<circle class="docs-shot-number" cx="647" cy="95" r="18" /><text x="647" y="95" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M647 240 L731 240" marker-end="url(#motion-tab-arrow)" />
<circle class="docs-shot-number" cx="647" cy="240" r="18" /><text x="647" y="240" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M647 391 L731 391" marker-end="url(#motion-tab-arrow)" />
<circle class="docs-shot-number" cx="647" cy="391" r="18" /><text x="647" y="391" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M647 423 L731 423" marker-end="url(#motion-tab-arrow)" />
<circle class="docs-shot-number" cx="647" cy="423" r="18" /><text x="647" y="423" class="docs-shot-number-text">5</text>
<path class="docs-shot-arrow" d="M647 766 L731 766" marker-end="url(#motion-tab-arrow)" />
<circle class="docs-shot-number" cx="647" cy="766" r="18" /><text x="647" y="766" class="docs-shot-number-text">6</text>
</svg>
</div>

<figcaption>The Motion tab. 1 — Property Browser. 2 — Shape. 3 — Appearances. 4 — Templates. 5 — Replicator. 6 — Modifiers.</figcaption>
</figure>

### Property Browser

**Property Browser** – a searchable list of every value of this clip that can be animated. Open it with its arrow and type part of a name, such as "radius" or "opacity". **Fav** marks a value as a favourite for all your projects; the pin marks it for this clip only. Both show the value as a curve in the timeline's Graph mode, even before it has keyframes.

### Shape

**Shape** – which kind of shape: **Rectangle**, **Ellipse**, **Polygon**, **Star** or **Path**. Switching keeps the size and the appearances. Choosing **Path** starts a straight line as wide as the shape.

**W** and **H** – width and height of the shape, in pixels of the composition. At least 1; a new shape is 320 × 180. For a polygon or a star they only frame the shape; its radius sets the size.

**Radius** (Rectangle) – rounds the corners, in pixels. 0 gives sharp corners; half the height gives a pill. At least 0, default 0.

**Points** (Polygon, Star) – how many corners or rays. 3 to 32; default 6 for a polygon and 5 for a star.

**Radius** (Polygon) – how far the corners are from the centre, in pixels. At least 1.

**Outer** and **Inner** (Star) – how far the tips and the dips between them are from the centre, in pixels. A small Inner makes a sharp, spiky star, Inner close to Outer an almost round one. Inner stays below Outer.

**Corner** (Polygon, Star) – rounds the corners, in pixels. At least 0, default 0.

### Path

A path is a line through points, open or closed, with curve handles. It shows its outline only with a **Stroke** under Appearances; a fill needs a closed path.

**Path points and handles** – open it to edit one point at a time with numbers. **Point** picks the point, **Position** places it, **Incoming handle** and **Outgoing handle** bend the curve on either side, in pixels from the point. **Insert point after** splits the line after the chosen point, **Corner point** removes its handles for a sharp corner, **Remove point** deletes it. A path holds at most 128 points; an open path needs at least 2, a closed one 3.

**Closed** – joins the last point to the first. Off for a new path.

**Trim Start** and **Trim End** – show only part of the line, as fractions of its length. Key Trim End from 0 to 1 and the line draws itself. 0 to 1, defaults 0 and 1; Start stays below End.

**Trim Offset** – slides the visible part along the line; on a closed path it runs round and round. 0 to 1, default 0.

**Dash Length** and **Dash Gap** – cut the line into dashes of that length with gaps between, in pixels. 0 for either means a solid line. At least 0, default 0.

**Dash Offset** – slides the dashes along the line, in pixels; animate it for marching ants. At least 0, default 0.

<figure class="docs-shot docs-clip">
<video src="assets/motion/clips/path-trim-dash.mp4" poster="assets/motion/clips/path-trim-dash.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="A white S-shaped line draws itself from left to right on black, then turns into dashes that march along the curve."></video>
<figcaption>Trim End draws the line, Dash Offset makes the dashes march.</figcaption>
</figure>

### Appearances

**Appearances** – the list of fills and outlines the shape is painted with, painted from the top of the list down: each row lies over the one above it. A new shape has one white **Fill**. Choose from **Add…** to add a **Color Fill**, a **Stroke**, a **Linear Gradient**, a **Radial Gradient** or a **Texture Fill**. A shape holds at most 8.

Each row has a box that shows or hides it, the arrows that move it down or up, **Duplicate** and **Remove**. Click its name to edit it below.

**Presets** – keep a set of appearances under a name. Type a name in **Save as preset…** and press **Save**; pick one from **Saved presets…** and press **Apply**. Presets stay in this browser and cannot hold a Texture Fill.

**Blend** – how this appearance mixes with the ones below: normal, multiply, screen, add, overlay or difference. Default normal.

**Opacity** – how strong this appearance is. 0 to 1, default 1.

**Color** – the colour of a Color Fill or a Stroke. A new fill is white, a new stroke black.

**Width** (Stroke) – how thick the outline is, in pixels. At least 0, default 4.

**Alignment** (Stroke) – where the outline sits: **Center** on the edge, **Inside** or **Outside** of it. Default Center.

**Start X**, **Start Y**, **End X** and **End Y** (Linear Gradient) – where the colours run from and to, as fractions of the shape: 0 is the left or top edge, 1 the right or bottom. A new gradient runs from left to right.

**Center X**, **Center Y** and **Radius** (Radial Gradient) – the middle of the circle and how far it reaches, as fractions of the shape. Default the centre and 0.5.

**Gradient Stops** – the colours of a gradient and where they sit, from 0 to 100 %. A gradient has 2 to 8 stops.

**Media** (Texture Fill) – the picture or video from the Media panel that fills the shape. **None** at first.

**Fit** – how the picture fills the shape: contain, cover, fill, stretch or tile. Default contain.

**Time** – for a video: which moment of it, in seconds. The fill shows that one frame; it does not play.

**Position X**, **Position Y**, **Scale X**, **Scale Y** and **Rotation** – move, scale and turn the picture inside the shape.

### Templates

**Templates** – save the whole shape with its appearances, replicator and keyframes, and place it again later. Type a name in **Save as template…**, optionally a **Category (optional)**, and press **Save**. To use one, pick it from **Saved templates…** (filter with **All categories**) and press **Apply**: it lands at the playhead on the same track. Templates stay in this browser and leave out expressions.

### Replicator

**Replicator** – the box turns copying on; off at first. The list beside it chooses the layout: **Grid**, **Linear** or **Radial**.

**Columns** and **Rows** (Grid) – how many copies across and down. 1 to 10,000, default 3 each.

**Spacing X** and **Spacing Y** (Grid) – distance between the copies, in pixels. Default 120 each.

**Pattern X** and **Pattern Y** (Grid) – shifts every second row, for a brick or honeycomb pattern. Half the spacing gives an even offset. Default 0.

**Count** (Linear) – how many copies in the row. 1 to 100,000, default 3.

**Step X** and **Step Y** (Linear) – how far each copy is from the one before, in pixels. Default 120 and 0: a row to the right.

**Count** (Radial) – how many copies on the circle. 1 to 100,000, default 8.

**Center X** and **Center Y** (Radial) – the middle of the circle, in pixels from the shape's centre. Default 0.

**Radius** (Radial) – how big the circle is, in pixels. At least 0, default 180.

**Start** and **End** (Radial) – the arc the copies sit on, in degrees. 0 to 360 is a full circle; 0 to 180 a half. Defaults 0 and 360.

**Sampling** (Radial) – **Exclusive end** leaves the end angle free, so a full circle has no double copy; **Inclusive end** puts a copy on both ends, for an open arc. Default Exclusive end.

**Auto orient** (Radial) – turns each copy to face outwards. Off at first.

**Offset** – how the offset below is spread over the copies. **Cumulative** grows it from nothing on the first copy to the full amount on the last; **Absolute** gives every copy the full amount. Default Cumulative.

**Offset X** and **Offset Y** – move the copies, in pixels. Default 0.

**Rotation** – turns each copy around its own centre, in degrees; the copies stay in place. With Cumulative, each copy turns a little more than the one before. Default 0.

**Scale X** and **Scale Y** – scale the copies. 0.5 makes the last copy half as big. Default 1.

**Fade** – the opacity the copies fade to, in per cent. 0 % lets the row fade out. 0 to 100 %, default 100 %.

**Instance limit** – the most copies this shape may draw, to keep the editor fast. 1 to 100,000, default 10,000.

<figure class="docs-shot docs-clip">
<video src="assets/motion/clips/replicator-cumulative.mp4" poster="assets/motion/clips/replicator-cumulative.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="A row of twelve blue squares on black. The first stays upright and opaque; each square to the right turns a little more and is a little fainter, and the whole row spins to a full turn and back."></video>
<figcaption>Cumulative offset: each copy turns and fades a little more than the one before.</figcaption>
</figure>

### Expressions

**Expressions** – a short formula that drives one replicator offset instead of its keyframes. Choose the value under **Add expression** (for example `replicator.offset.rotation`), type the formula and press **Set**. A formula can use numbers, `time` (seconds on the timeline, counted from its start, not from the clip's start), `index` (the copy, from 0), `count` (how many copies), `+ - * / %`, `sin()`, `cos()` and `random(seed, index)`, where seed is a whole number you choose. `sin(time * 2 + index * 0.5) * 30` makes the copies sway in a wave.

**Fallback** – the number used when the formula cannot give one, such as after a division by 0. Default 0.

**Enabled** – switches a formula off without deleting it. **Remove** deletes it.

### Modifiers

**Modifiers** – change each copy of the replicator a little differently. Choose one under **Add modifier**: **Random**, **Noise**, **Oscillator** or **Field**. Each modifier has **Enabled**, arrows to change the order and **Remove**; click its name to open it.

**Seed** (Random, Noise) – picks another pattern of chance; the same seed always gives the same result. A whole number from 0, default 1.

**Index frequency** and **Time frequency** (Noise) – how fast the noise changes from copy to copy and over time (in cycles per second). Default 1 each.

**Octaves**, **Lacunarity** and **Persistence** (Noise) – how much fine detail the noise has. Octaves 1 to 8 (default 1) adds layers of finer noise, Lacunarity 1 to 8 (default 2) makes each layer finer, Persistence 0 to 1 (default 0.5) makes them stronger.

**Waveform** (Oscillator) – **Sine** for a smooth swing, **Triangle** for a straight back and forth, **Square** for a jump between two values. Default Sine.

**Frequency** (Oscillator) – swings per second. 0 to 1,000, default 1.

**Cycles across instances** (Oscillator) – how many full waves run along the row of copies. Default 1.

**Phase** (Oscillator) – shifts the wave, in degrees. Default 0.

**Center X**, **Center Y**, **Radius** and **Exponent** (Field) – a circle of influence: copies near the centre get the full amount, copies at the radius nothing. Exponent above 1 shrinks the strong area towards the centre, below 1 spreads it out towards the edge. Radius default 200 pixels; Exponent 0.01 to 32, default 1.

**Targets** – which offset a modifier changes (position, rotation, scale or fade of the copies), whether it is added (**Add**) or multiplied (**Multiply**), and the **Amount**. A new modifier adds 50 to Offset X.

**Falloff** – **Enable falloff** limits all modifiers to the area of another motion shape, chosen under **Shape**. The list offers only rectangle and ellipse shapes. A falloff saved earlier on another shape shows a warning under **Shape**, because the copies would disappear. **Feather** softens its edge (0 to 10, as a fraction of the shape), **Invert** works outside it instead, **Clip** hides the copies outside.

## Limits

- At most 8 appearances per shape and 8 stops per gradient.
- At most 100,000 copies; the **Instance limit** sets a lower ceiling.
- A path's points cannot have keyframes; its Trim and Dash values can. The path is edited with numbers, not in the preview.
- Expressions and modifiers change the replicator offsets only, not the size or the colour of the shape.
- A fill on an open path, and the trim and dash of a fill, do nothing: they shape the stroke only.

## Technical details

Value paths such as `shape.size.w`, `replicator.radial.count` or `appearance.<id>.opacity` are what keyframes, expressions and the AI agent use. Saved presets and templates live in the browser's local storage. More: [Motion Design internals](./Motion-Design-Internals.md).
