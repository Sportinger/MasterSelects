# Editable Motion Graphics

Ask the AI agent for a title, a banner or a lower third, and it builds one from ordinary editor parts: text clips, motion shapes behind them and keyframes for the move in and out. No video is rendered, so you can change the words, the colours, the place and the timing afterwards like anything else on your timeline.

You need the [AI chat](./AI-Integration.md), so an account with credits or guest credits.

## Try it

1. Open the [AI chat](./AI-Integration.md): **Chat** at the bottom of the window with **Direkt**, or **AI Studio → Chat** in the editor.
2. Type what you want, with the time, the words and the move, for example: *"At 00:15, create a two-line lower third for Leonie Berger / Production Manager. Fly it in from the right with a short overshoot, keep it readable, then fade it out."*
3. The agent places it on the timeline. You can ask it to look at the result at several moments and correct it.
4. Double-click the new composition clip and select one of its text clips: **Properties** opens on the **Hook** tab.

**Tip:** say how long it should stay readable and where it should come from. The agent keeps at least half a second of still, readable title between the move in and the move out.

## What you get

The graphic, the agent calls it a *hook*, has one text clip and one bar (a rectangle motion shape) for every line. The agent packs them into one **composition clip** on your timeline; double-click it to see the parts. Their moves are normal position and opacity keyframes:

- **In** from the left, right, top or bottom, or as a fade, with a little overshoot if you ask for it.
- **Out** to the left, right, top or bottom, or as a fade.
- Without a distance, it starts and ends outside the picture.

The whole graphic arrives as one step: one **Ctrl+Z** removes it again. Ask in the chat for changes ("make the bar dark blue", "move it to the top"), or edit it yourself.

<figure class="docs-shot docs-clip">
<video src="assets/ai/hook-lower-third.mp4" poster="assets/ai/hook-lower-third.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The dancer on the dark stage; after a second a two-line lower third, Leonie Berger over Production Manager, slides in from the right edge, swings a little past its place and settles, holds while she dances, then fades out"></video>
<figcaption>In from the right with overshoot, a readable hold, then a fade.</figcaption>
</figure>

## Options

Select any text or bar inside a hook: **Properties** shows the **Hook** tab. Changes here keep all lines of the graphic in line with each other.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The editor with the composition Lower Third — Leonie Berger open in the timeline: two text clips and two background shapes with their keyframes; the Preview shows the two lines in dark bars over the transparency grid, and Properties shows the Hook tab with Row 1 and Row 2, Style Target All rows, Text, Background and Layout](assets/ai/hook-tab.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 699" aria-hidden="true" focusable="false">
<defs><marker id="hook-tab-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M729 45 L813 45" marker-end="url(#hook-tab-arrow)" />
<circle class="docs-shot-number" cx="729" cy="45" r="18" /><text x="729" y="45" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M730 141 L814 141" marker-end="url(#hook-tab-arrow)" />
<circle class="docs-shot-number" cx="730" cy="141" r="18" /><text x="730" y="141" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M730 325 L814 325" marker-end="url(#hook-tab-arrow)" />
<circle class="docs-shot-number" cx="730" cy="325" r="18" /><text x="730" y="325" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M730 405 L814 405" marker-end="url(#hook-tab-arrow)" />
<circle class="docs-shot-number" cx="730" cy="405" r="18" /><text x="730" y="405" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Hook: the words of every row. 2 — Style Target: all rows or one. 3 — Background: the bar behind the words. 4 — Layout: place and size.</figcaption>
</figure>

**Hook** – one text field per line. Type to change the words; each line stays centred in its bar.

**Style Target** – **All rows** changes every line at once; choose **Row 1**, **Row 2** … to give one line its own style.

**Text** – the font, its weight, **Size** (8 to 500 pixels, default 64), **Line** (line height, 0.5 to 3, default 1.12), **Track** (letter spacing, −10 to 50 pixels, default 0) and the **Text** colour.

**Background** – the bar behind the words: its **Fill** colour, its **Opacity** (0 to 100 %, default 90 %) and the **Radius** of its corners (default 0). Tick **Stroke** for an outline with its own colour, **Width** (default 4 pixels), **Opacity** (default 100 %) and alignment (**Inside**, **Center**, **Outside**).

**Layout** – where the graphic sits and how big it is, in pixels: **X** and **Y** of its top-left corner, **W** (width) and **H** (height of one row), both at least 24, **Gap** between the rows (default 0) and **Pad X** and **Pad Y**, the room between the words and the edge of the bar.

To change the move itself, use the keyframes of the clips: [Keyframes](./Keyframes.md).

## Limits

- A hook holds up to four lines.
- If it looks wrong, ask again or press **Ctrl+Z**.
- If you delete one text or bar of a hook, the agent can no longer change it; the Hook tab shows only the complete lines.
- Parts on a locked track cannot be changed in the Hook tab.
- A plain stack of titles, which the agent can also build, has no Hook tab: edit its text clips and shapes one by one.
- Text in a hook is always centred in its bar.

## Technical details

Each part carries the same hook id, so the agent finds and updates the whole graphic later. How the agent builds and checks it: [Editable Motion Graphics internals](./Editable-Motion-Graphics-Internals.md).
