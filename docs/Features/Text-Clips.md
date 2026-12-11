# Text Clips

A text clip puts a title, a caption, a credit or a counter into the picture. It sits on a video track like any other clip, so you can move it, fade it, mask it and put effects on it. On the timeline the **Text clip** shows a T and its first words. You type and style it in the **Text tab** of Properties, and in the preview its **Text bounds** hold the words.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The editor with the white title Summer Nights on an empty composition, its text bounds drawn in the preview with red corners, the text clip on the timeline and the Text tab open in Properties](assets/text/text-clip-editor.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="text-clip-editor-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M729 45 L813 45" marker-end="url(#text-clip-editor-arrow)" />
<circle class="docs-shot-number" cx="729" cy="45" r="18" /><text x="729" y="45" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M207 351 L291 351" marker-end="url(#text-clip-editor-arrow)" />
<circle class="docs-shot-number" cx="207" cy="351" r="18" /><text x="207" y="351" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M43 496 L127 496" marker-end="url(#text-clip-editor-arrow)" />
<circle class="docs-shot-number" cx="43" cy="496" r="18" /><text x="43" y="496" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Text tab: the words and their look. 2 — Text bounds: the box the words wrap in; drag its red corners. 3 — Text clip: on the timeline it shows a T and the first words.</figcaption>
</figure>

## Try it

1. Right-click empty space on a video track and choose **Add Layer → Text**. A clip of 5 seconds with the words *Enter text* appears.
2. Open **Properties → Text** and type your words into **Text**.
3. Pick a **Font**, then make it bigger with **Font Size**.
4. Drag the clip on the timeline to where the title should appear.

**Tip:** a new text clip fills the whole picture with its box and centres the words in it. Drag a new box in the preview to place a title somewhere else.

## Type and shape it in the preview

Select a text clip, put the preview in **Edit** mode and **double-click** the words. The **Text bounds**, the box the words live in, appear as an outline with red corners.

- **Click** inside the box to type right in the picture.
- **Drag** in empty space to draw a new box for the selected clip.
- **Drag a red corner** to resize the box. Hold **Ctrl** (**⌘** on a Mac) to move that one corner freely, for a slanted box; the lines then wrap along its sloping sides.
- **Drag an edge** to move one side. **Double-click an edge** to straighten it again.
- **Ctrl+drag** inside the box moves the whole box.
- Hold **Shift** to snap to the edges and the centre of the picture.

Typing in the preview pauses while the editor plays. The **Rectangular** button in the **Area Text** section turns a slanted box back into a plain rectangle.

<figure class="docs-shot docs-clip">
<video src="assets/text/text-draw-box.mp4" poster="assets/text/text-draw-box.webp" width="1280" height="636" autoplay muted loop playsinline preload="none" aria-label="Screen recording: in Edit mode a four-line white title sits in a red-cornered box on the left of a black Preview, the Text tab open beside it; the pointer drags out a new box on the right and the words move into it, then a Ctrl-drag pulls the top left corner to the right, the left side slopes and each line starts further in along it"></video>
<figcaption>Draw a box, then slant it: the lines follow the sloping side.</figcaption>
</figure>

## Change many titles at once

Select several text clips and change a value in the Text tab: it changes on all of them. A note says how many clips you are editing.

- **Sizes and spacings move together.** Sizes 40, 60 and 80 become 50, 70 and 90 when you raise the active clip by 10. No clip goes past its limit.
- **Choices are copied.** Weight, style, colours, alignment and switches take the value you pick on every clip.
- **A new font keeps each clip's weight** where the font has it, otherwise the nearest one.
- **The words stay their own.** Each clip keeps its text, its **Value** and its **Follow** link.
- **Keyframe diamonds** set or remove keys on all selected clips, each at its own time under the playhead.

Locked tracks and clips that are not text are left out, and nothing can be changed while an export runs. The whole change is one **Ctrl+Z**.

**Tip:** hover the closed **Font** field and turn the mouse wheel to step through the fonts. The selected titles show each one at once. In the opened list the wheel only scrolls; the font changes when you click one.

## Animated numbers (`{value}` tokens)

Write `{value}` into the text and the clip prints a number that can change on every frame: a counter, a speed read-out, a year that rolls by.

| You type | It shows |
|---|---|
| `{value}` | the **Value**, up to 2 decimals: `6.83`, `1` |
| `{value:2}` | exactly 2 decimals (0 to 6): `1.00` |
| `{value*100:0}%` | the Value times 100, no decimals: `683%` |
| `{time}`, `{time:1}` | seconds since the clip started |
| `{frame}` | the frame number since the clip started |
| `{timecode}` | the clip's own time as `00:00:04:12` |

Text in braces that is none of these stays as you typed it.

**Value** appears in the Content section. Give it keyframes from 0 to 100, and the number counts up. **Follow** lets another clip drive it instead: pick a clip, then its **Property**, for example the **Speed** of a video during a speed ramp, its opacity or its position. The own Value row then hides. If the followed clip is deleted, the text prints its own Value again and Follow shows **Missing clip**; choose **None (own keyframes)** to get the Value row back.

<figure class="docs-shot docs-clip">
<video src="assets/text/text-speed-value.mp4" poster="assets/text/text-speed-value.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The dancer turning while the shot slows down and speeds up again; a white line at the bottom reads Speed 1.00x, falls to 0.30x and climbs back to 1.00x"></video>
<figcaption>The text follows the video's Speed while it ramps down and up again.</figcaption>
</figure>

## In a shared project

When two people change the same text in a [shared project](./guides/working-together.md), the text typed last stays. Typing together, where both texts merge as in a shared document, is built, but not switched on yet on masterselects.com.

## In the Nodes tab

A text clip opened in the [Nodes tab](./Node-Canvas.md) shows its settings as cards: Text Content, Typography, Text Layout, Fill, Stroke, Shadow and Text Render. A card's **Reusable text settings** save its values under a **Name** with **Save settings**; pick one under **Preset** and press **Apply settings** to give another clip the same look. These presets stay in this browser.

## Limits

- Text clips go on video tracks only.
- Over another clip, the double-click that opens the text bounds selects the clip underneath instead, because a second click on the same spot steps to the next layer down.
- Text on a path has no control in the Text tab yet. The AI agent can set one.
- The **Font** list holds 52 Google Fonts. A new clip starts in Arial, which is not in that list, so the field shows Roboto; right-click the field to go back to Arial. A font that cannot load is drawn in a fallback face.
- The words are drawn as a picture at the size of the composition. Scaling a clip far beyond 100 % makes the edges soft; raise **Font Size** instead.

## Find your way

| I want to… | Page |
|---|---|
| know every control of the Text tab | [The Text tab](./Text-Clips-Options.md) |
| animate a title | [Keyframes](./Keyframes.md) |
| show spoken words as captions | [Dynamic Captions](./Captions.md) |
| make a lower third with the AI agent | [Editable Motion Graphics](./Editable-Motion-Graphics.md) |
| put text in a 3D scene | [3D layers](./3D-Layers.md) |

## Technical details

Text is drawn with the browser's 2D canvas and then treated like any picture: effects, masks, blend modes and export work as on video. How the text is drawn, cached and saved: [Text clips internals](./Text-Clips-Internals.md).
