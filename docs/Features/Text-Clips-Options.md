# The Text tab

Every control of a text clip, from top to bottom. Select a text clip and open **Properties → Text**. Start with [Text clips](./Text-Clips.md).

Most numbers have a keyframe diamond beside them, so they can change over time: [Keyframes](./Keyframes.md). Right-click a value to set it back to its default. With several text clips selected, every change reaches all of them: [Change many titles at once](./Text-Clips.md#change-many-titles-at-once).

## Options

<!-- picture pending: kind=editor-shot; shows=the whole Text tab of a selected text clip, every section open; callouts=1 Text, 2 Font, 3 Stroke, 4 Align, 5 Area Text, 6 Reveal, 7 Shadow; state=text clip "Summer Nights" selected, Properties → Text, Stroke and Shadow switched on, Reveal section open; caption=The Text tab. 1 — Text: the words. 2 — Font. 3 — Stroke. 4 — Align. 5 — Area Text. 6 — Reveal. 7 — Shadow. -->

### Content

What the clip says.

**Text** – the words. Press Enter for a new line. A new clip says *Enter text*. Write `{value}`, `{time}`, `{frame}` or `{timecode}` to print a changing number: [Animated numbers](./Text-Clips.md#animated-numbers-value-tokens).

**Value** – the number that `{value}` prints. Give it keyframes to count up or down. The slider runs from 0 to 100; type any number between −1,000,000,000 and 1,000,000,000. Default 0.

**Follow** – lets another clip drive the Value. Choose a clip from the list; **None (own keyframes)** is the default and uses the Value above. A deleted clip shows as **Missing clip**.

**Property** – appears once Follow names a clip: which of its numbers to print, for example **Speed**, **Opacity** or a position. Only numbers that can have keyframes are listed.

### Text

The look of the letters.

**Font** – the typeface: 52 Google Fonts, each shown in its own face. A new clip starts in Arial, which is not in the list, so the field shows Roboto although the text is drawn in Arial. Hover the closed field and turn the mouse wheel to try one font after the other.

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

<!-- picture pending: kind=doc-clip-loop; shows=the four reveal modes writing "Summer Nights" on, in a 2 × 2 grid labelled Typewriter, Decode, Fade, Rise; callouts=; state=four text clips with Reveal keyed 0 → 1 over 2 s, Reveal Spread 3, Cursor Block for Typewriter and Decode; caption=Typewriter, Decode, Fade and Rise with Reveal running from 0 to 1. -->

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
