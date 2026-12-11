# The Text tab

Every control of a text clip, from top to bottom. Select a text clip and open **Properties → Text**. Start with [Text clips](./Text-Clips.md).

Most numbers have a keyframe diamond beside them, so they can change over time: [Keyframes](./Keyframes.md). Right-click a value to set it back to its default. With several text clips selected, every change reaches all of them: [Change many titles at once](./Text-Clips.md#change-many-titles-at-once).

## Options

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The whole Text tab of a selected text clip: Content, Text with font and size, Stroke, Paragraph, Area Text, Reveal and Shadow](assets/text/text-tab-all.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 1515" aria-hidden="true" focusable="false">
<defs><marker id="text-tab-all-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M41 120 L125 120" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="41" cy="120" r="18" /><text x="41" y="120" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M22 450 L106 450" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="22" cy="450" r="18" /><text x="22" y="450" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M75 703 L159 703" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="75" cy="703" r="18" /><text x="75" y="703" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M41 849 L125 849" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="41" cy="849" r="18" /><text x="41" y="849" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M75 957 L159 957" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="75" cy="957" r="18" /><text x="75" y="957" class="docs-shot-number-text">5</text>
<path class="docs-shot-arrow" d="M41 1143 L125 1143" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="41" cy="1143" r="18" /><text x="41" y="1143" class="docs-shot-number-text">6</text>
<path class="docs-shot-arrow" d="M75 1329 L159 1329" marker-end="url(#text-tab-all-arrow)" />
<circle class="docs-shot-number" cx="75" cy="1329" r="18" /><text x="75" y="1329" class="docs-shot-number-text">7</text>
</svg>
</div>

<figcaption>The Text tab. 1 — Text: the words. 2 — Font. 3 — Stroke. 4 — Align. 5 — Area Text. 6 — Reveal. 7 — Shadow.</figcaption>
</figure>

### Content

What the clip says.

**Text** – the words. Press Enter for a new line. A new clip says *Enter text*. Write `{value}`, `{time}`, `{frame}` or `{timecode}` to print a changing number: [Animated numbers](./Text-Clips.md#animated-numbers-value-tokens).

**Value** – the number that `{value}` prints. Give it keyframes to count up or down. The slider runs from 0 to 100; type any number between −1,000,000,000 and 1,000,000,000. Default 0.

**Follow** – lets another clip drive the Value. Choose a clip from the list; **None (own keyframes)** is the default and uses the Value above. A deleted clip shows as **Missing clip**.

**Property** – appears once Follow names a clip: which of its numbers to print, for example **Speed**, **Opacity** or a position. Only numbers that can have keyframes are listed.

### Text

The look of the letters.

**Font** – the typeface: 52 Google Fonts, each shown in its own face. A new clip starts in Arial, which is not in the list, so the field shows Roboto although the text is drawn in Arial. Right-click the field to go back to Arial. Hover the closed field and turn the mouse wheel to try one font after the other.

**Style** – two lists side by side. The first sets the weight, from Thin to Black; weights the font does not have are dark and cannot be picked. The second sets **Normal** or **Italic**. Default Regular (400), Normal.

**Font Size** – how big the letters are, in pixels of the composition. 40 reads as a caption in HD, 72 as a title, 200 and more fills the frame. 1 to 500, default 72.

**Line Height** – the space between lines, as a multiple of the font size. 1 sets lines tight, 1.5 airy. 0.1 to 5, default 1.2.

**Letter Spacing** – space added between the letters, in pixels. Negative values pull them together; 10 to 30 gives a wide, calm title look. −100 to 200, default 0.

**Fill** – the colour of the letters. Default white.

### Stroke

**Stroke** – an outline around every letter. The switch in the header turns it on; off at first.

**Color** – the colour of the outline. Default black.

**Stroke Width** – how thick the outline is, in pixels. 2–4 keeps white text readable over a busy picture, 10 and more turns the letters into bold shapes. 0 to 100, default 2.

### Paragraph

**Align** – six buttons. The first three set the lines **left**, **centred** or **right**. The other three put the block at the **top**, the **middle** or the **bottom** of its box. Default centred and middle.

### Area Text

**Area Text** – the box the words wrap in. It is on for a new clip and covers the whole picture. Long lines wrap at its edge, words that do not fit below it are cut off, and its shape can be slanted in the preview. Switched off, the lines break only where you press Enter and sit in the middle of the picture, 50 pixels from the side for left or right alignment; move them with the clip's position. The keyframe diamond in the header keys the shape of the box, so it can change over time.

**Position** – **X** and **Y** of the box's top-left corner, in pixels of the composition. 0 and 0 is the top-left of the picture.

**Size** – **W** and **H** of the box, in pixels. At least 24.

**Bounds** – **Rectangular** turns a slanted box back into a rectangle.

### Reveal

Writes the text on, letter by letter. Key **Reveal** from 0 to 1 and the words appear over that time. The section opens by itself once Reveal is below 1 or has keys.

**Mode** – how each letter appears.
- **Typewriter** – letters pop in one after the other. The default.
- **Decode** – a few random signs run ahead of the text and turn into the real letters.
- **Fade** – letters fade in, in a soft wave.
- **Rise** – letters fade in and float up into place.

**Reveal** – how much of the text shows. 0 shows nothing, 0.5 half of the letters, 1 all of them. 0 to 1, default 1.

**Reveal Spread** – how many letters are on their way at once. For Decode it is the number of random signs ahead of the text; for Fade and Rise the width of the soft wave. 1 makes a hard edge, 10 a long, gentle one. Typewriter has no spread. 0.5 to 40, default 3.

**Cursor** – for Typewriter and Decode: **Block** shows a block cursor at the end of the written text. Default **Off**.

<figure class="docs-shot docs-clip">
<video src="assets/text/text-reveal-modes.mp4" poster="assets/text/text-reveal-modes.webp" width="966" height="398" autoplay muted loop playsinline preload="none" aria-label="Four black cells, each writing the white words Summer Nights on: Typewriter adds the letters one by one behind a block cursor, Decode scrambles them into place, Fade fades them in with a soft edge, Rise lifts them up as they fade in"></video>
<figcaption>Typewriter, Decode, Fade and Rise with Reveal running from 0 to 1.</figcaption>
</figure>

### Shadow

**Shadow** – a soft shadow behind the letters. The switch in the header turns it on; off at first.

**Color** – the colour of the shadow. Default black at half strength.

**Shadow Offset X** and **Shadow Offset Y** – how far the shadow falls to the right and down, in pixels. Negative values move it left and up. −500 to 500, default 4 each.

**Shadow Blur** – how soft the shadow is, in pixels. 0 gives a hard copy of the letters, 20 a soft glow. 0 to 200, default 8.

## Limits

- Text, Font, Style, Fill, the colours, Align, Mode and Cursor have no keyframes; Font Size, Line Height, Letter Spacing, Stroke Width, the shadow numbers, Reveal, Reveal Spread, Value and the box shape do.
- The Text tab edits 2D text. 3D text has its own tab: [3D layers](./3D-Layers.md).
- On a caption clip the text field says **Live from transcript**: the words come from the transcript, so it cannot be typed there. See [Dynamic Captions](./Captions.md).

## Technical details

Values are stored in pixels of the composition. When the composition size changes, the box scales with it. The numbers that can be keyed are `text.<name>` properties (`text.fontSize`, `text.reveal`, `text.value` …); the box shape is a path property. More: [Text clips internals](./Text-Clips-Internals.md).
