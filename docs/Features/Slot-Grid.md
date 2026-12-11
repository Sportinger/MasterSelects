# Slot Grid

The Slot Grid turns your compositions into cues you launch live. Each slot holds one composition; a click plays it on its layer, with a soft crossfade from what played before. Use it for a show, a VJ set or a rehearsal of cues.

## Try it

1. Click **Slot Grid View** in the timeline toolbar (the grid icon at its right end). The timeline turns into a grid of 4 rows and 12 columns.
2. Drag a composition from the Media panel onto a slot. A video or picture works too: the slot gets a new composition for it.
3. Click the slot. It fades in on the layer of its row, and the preview shows it.
4. Click another slot in the same row. It fades in over the first one.
5. Click an empty slot in that row to fade the layer out.

**Tip:** the **Live** workspace in the workspace bar opens the timeline as a Slot Grid right away, next to the program output.

## The grid

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Timeline panel in the Slot Grid view: Deck 1 with three compositions in row A and three in row B, the first slot of row A playing; the bar at the top holds the timeline button, the deck tabs and Preview, the layer faders sit at the left and the column numbers on top](assets/slot-grid/slot-grid-view.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 364" aria-hidden="true" focusable="false">
<defs><marker id="slot-grid-view-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 342 L13 34" marker-end="url(#slot-grid-view-arrow)" />
<circle class="docs-shot-number" cx="22" cy="342" r="18" /><text x="22" y="342" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M216 22 L132 22" marker-end="url(#slot-grid-view-arrow)" />
<circle class="docs-shot-number" cx="216" cy="22" r="18" /><text x="216" y="22" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M862 22 L946 22" marker-end="url(#slot-grid-view-arrow)" />
<circle class="docs-shot-number" cx="862" cy="22" r="18" /><text x="862" y="22" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M112 228 L28 228" marker-end="url(#slot-grid-view-arrow)" />
<circle class="docs-shot-number" cx="112" cy="228" r="18" /><text x="112" y="228" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M403 138 L403 54" marker-end="url(#slot-grid-view-arrow)" />
<circle class="docs-shot-number" cx="403" cy="138" r="18" /><text x="403" y="138" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Slot Grid View: switches between timeline and grid. 2 — Deck tabs: pages of 4 × 12 slots. 3 — Preview: what the preview shows. 4 — Layer fader: the opacity of its row. 5 — Column number: launches the whole column.</figcaption>
</figure>

The four rows are four layers, **A** to **D**. Row **A** is the top layer, **D** the bottom one. Slots of different rows play at the same time, stacked like tracks; slots of the same row replace each other.

**Slot Grid View** switches the timeline panel between the timeline and the grid. Hold **Ctrl+Shift** and scroll down over the timeline to zoom out into the grid; scroll up over a filled slot to zoom back into that slot's timeline. Over an empty slot, scrolling up does nothing. In the grid the bar at the top carries the timeline button, the deck tabs and **Preview**.

**Deck tabs** – a deck is one page of 4 × 12 slots. **Deck 1**, **Deck 2** and so on sit next to the **Slot Grid** title; **+** opens a new, empty deck. Switching decks changes only what the grid shows: layers keep playing, also those started on another deck. A slot plays on the layer of its row on every deck. A small dot on a tab marks a deck with a slot playing right now. Slot names on later decks carry the deck number, such as `2·A3`. A deck that holds slots is saved with the project; an empty one stays until you close the project.

**Column number** – click a number above the grid to launch every filled slot of that column of the shown deck, each on its layer, at once. Rows that are empty in that column fade out.

**Layer fader** – the box at the start of each row (`A` to `D`) is the opacity of that layer. Drag it up or down. The **M** box in the top left corner sets the opacity of all layers together. The two multiply: **A** at 50 % with **M** at 50 % shows layer A at 25 %. 0 to 100 %, default 100 %. The faders are not saved with the project.

### Preview in the slot view

**Preview** at the right end of the bar decides what the preview shows while the grid is open:

- **Slot program** – only what the slots play, layers A to D with their faders, whatever composition is open.
- **a composition** (the open ones are listed) – the preview shows that composition and makes it the active one, as a click on its tab does. Layers keep playing on top of it. A composition that holds a [slot output](#slot-output) shows the slots inside it instead.

Until you choose, the preview shows the open composition when it holds a slot output, otherwise **Slot program**. Your choice stays in this browser. Clicking slots never changes it.

## Live session

### Launch slots

A **click** on a filled slot plays it on its layer, with its crossfade. The slot is selected and Properties shows its **Slot Clip** tab. The timeline keeps the composition it shows.

- **Click the playing slot again** to restart it from its **In** point, without a fade.
- **Click an empty slot** to fade its layer out.
- **Double-click** a slot, or right-click it and choose **Open in Editor**, to edit its composition in the timeline.
- **Drag** a slot onto an empty slot to move it, or onto a filled one to swap them.
- **Drop** a video or picture from the Media panel onto a slot: it gets a new composition of the file's size, which opens in the timeline. A picture gives a 60-second composition. Dropped onto a filled slot, it pushes the old composition out of the grid; it stays in the Media panel.
- **Right-click** a slot for **Open in Editor**, **Map MIDI to Slot** and **Remove from Slot**.

Each filled slot shows a small picture of its timeline and, while it plays, its running time. A slot plays at the size of the output: a 4K slot in an HD output is scaled down to fit, an HD slot in a 4K output scaled up, and a slot of another shape is fitted whole and centred, with bars at the sides or at the top and bottom.

When you edit a composition that plays in a slot, the edited version takes over on its layer as soon as it has loaded.

<figure class="docs-shot docs-clip">
<video src="assets/slot-grid/slot-crossfade.mp4" poster="assets/slot-grid/slot-crossfade.webp" width="1280" height="668" autoplay muted loop playsinline preload="none" aria-label="The Slot Grid below the preview: the pointer clicks the first slot of row A and the preview shows the dancer, clicks the second slot and the picture crossfades to the harbour, then clicks an empty slot and the picture fades to black"></video>
<figcaption>Click a slot to play it, click another in the same row to crossfade, click an empty slot to fade the layer out.</figcaption>
</figure>

### Crossfades

<figure class="docs-shot docs-diagram">
<svg viewBox="0 0 640 170" role="img" aria-labelledby="slot-xfade-title">
<title id="slot-xfade-title">Layer A over time: slot A1 keeps playing while slot A2 fades in above it during the crossfade, then A1 stops</title>
<text x="10" y="44">Layer A</text>
<rect class="docs-diagram-lane" x="90" y="20" width="540" height="90" rx="4" />
<rect class="docs-diagram-clip" x="100" y="66" width="300" height="34" rx="4" />
<text x="112" y="88">A1 (playing)</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="280" y="28" width="340" height="34" rx="4" />
<text x="430" y="50">A2 (new)</text>
<rect class="docs-diagram-highlight" x="280" y="24" width="120" height="80" rx="4" />
<line class="docs-diagram-playhead" x1="280" y1="12" x2="280" y2="118" />
<text x="250" y="140">click A2</text>
<text x="290" y="160">Crossfade 1 s</text>
</svg>
<figcaption>A click on A2 starts the crossfade. A2 fades in above A1; A1 keeps playing until the fade ends.</figcaption>
</figure>

A slot fades in over its **Crossfade** time, on an empty layer too. When it replaces another slot, it fades in above the old one, which keeps playing until the fade is done. Clearing a layer fades the old slot out over its own crossfade time. A click during a fade carries on from the current mix, without a jump. Column launches fade every row the same way. While a fade runs, the **Range** of the **Slot Clip** tab shows a bar filling up, with **Crossfade in** or **Crossfade out**, the time and the slot on the other side; it reads **Loading…** while the new slot still loads.

A slot that has not been prepared yet loads first; until then the old slot stays on screen.

### Prepared slots

While the grid is open, every filled slot is prepared in the background, so a click shows it on the next frame. A small badge in the corner of each slot tells its state; the slot's tooltip ends with `Preload:` and the state.

| Badge | Means |
|---|---|
| **C** | unloaded to stay within the limit; loads on click |
| **Wi** | being prepared |
| **Wa** | ready to launch |
| **H** | playing on its layer |
| **F** | failed to prepare |
| **D** | the slot was emptied or moved |

Open the grid once before the show, so the slots read **Wa**. At most eight slots with video or sound stay prepared at a time; the one used longest ago is unloaded first, and the others load when you click them. Slots without video or sound have no limit.

## The Slot Clip tab

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Slot Clip tab of the playing slot A1 in Properties: Transport with Restart, Pause and Stop, Range with In at 1 s and Out at 6 s over the composition, End set to Loop, Crossfade at 1.00 s and the Knobs section](assets/slot-grid/slot-clip-tab.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 1357" aria-hidden="true" focusable="false">
<defs><marker id="slot-clip-tab-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M43 265 L127 265" marker-end="url(#slot-clip-tab-arrow)" />
<circle class="docs-shot-number" cx="43" cy="265" r="18" /><text x="43" y="265" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M43 392 L127 392" marker-end="url(#slot-clip-tab-arrow)" />
<circle class="docs-shot-number" cx="43" cy="392" r="18" /><text x="43" y="392" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M43 839 L127 839" marker-end="url(#slot-clip-tab-arrow)" />
<circle class="docs-shot-number" cx="43" cy="839" r="18" /><text x="43" y="839" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M105 1077 L189 1077" marker-end="url(#slot-clip-tab-arrow)" />
<circle class="docs-shot-number" cx="105" cy="1077" r="18" /><text x="105" y="1077" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M55 1177 L139 1177" marker-end="url(#slot-clip-tab-arrow)" />
<circle class="docs-shot-number" cx="55" cy="1177" r="18" /><text x="55" y="1177" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Transport: launch, pause and stop the slot. 2 — Range: the part of the composition the slot plays. 3 — End: what happens at Out. 4 — Crossfade: the fade time on its layer. 5 — Knobs: the MIDI knobs of this slot.</figcaption>
</figure>

Click a filled slot and Properties shows its **Slot Clip** tab. The settings belong to the composition in the slot and are saved with the project. At the top you see the slot's name (`A3`), whether it is **Active** on its layer or only **Loaded**, and its time.

**Transport** – **Launch** plays the slot on its layer (**Restart** while it plays), **Pause** holds it, **Stop** goes back to **In** and holds there. To take the slot off its layer, click an empty slot in its row.

**Range** – the part of the composition the slot plays. It shows the composition's tracks, the playhead of the layer and two handles: drag the left one for **In**, the right one for **Out**. Below, **Current**, **In**, **Out** and **Length** show the times. A slot always plays its own range from **In**, never from where the timeline's playhead stands. In starts at 0, Out at the end of the composition; the range is at least 0.05 seconds long.

**End** – what happens when the slot reaches **Out**. **Loop** jumps back to **In** and plays on; it is the default. **Hold Last Frame** stops on the last frame and keeps it on screen. **Clear** removes the slot from its layer.

**Crossfade** – how long this slot takes to fade in on its layer, over another slot or from nothing, under **Transition**. 0.3 s is a soft cut, 1 s a calm change, several seconds a slow dissolve. 0 is a hard cut, and the line below then reads **Cut**. The slider runs to 4 s; type up to 10 s into the number. 0 to 10 seconds, default 1 s.

### Knobs per slot

Each slot can have its own MIDI knobs: the same knob on your controller drives the opacity of one slot and an effect of the next, always for the slot you launched last.

MIDI is off until you switch it on: **Enable MIDI** in the [MIDI Controller Panel](./MIDI-Controller-Panel.md) or in Settings. It needs a browser with Web MIDI.

1. Launch the slot. It is now the focused slot; **Knobs** reads `Focused slot: its knobs are active.`
2. Double-click the slot to open its composition, select a clip, right-click a parameter name, choose **Learn MIDI** and move the knob.
3. The knob now belongs to this slot. It works only while this slot is the focused slot, the one launched last; a column launch focuses its top filled row. A knob learned while no slot is focused, or on a parameter outside the focused slot's composition, works always.

**Knobs** lists the slot's knobs with controller, parameter and range. **S** switches a knob between this slot only and every slot. **P** switches pickup, for knobs that send controller changes only.

**Pickup** is on for slot knobs. After a slot change, a knob does nothing until it reaches the parameter's current value, so nothing jumps. The [MIDI Controller Panel](./MIDI-Controller-Panel.md#pickup-where-to-move-a-knob) shows where each waiting knob has to go. Buttons always act at once. Knobs that are not tied to a slot act at once unless you switch **P** on.

- A knob works while its slot plays on a layer, while it is open in the editor, or both. Keyframed parameters keep their animation on a layer.
- A slot copied with **Duplicate** gets its own knobs: learning the same parameter in the copy adds a knob instead of replacing one, and each drives only its own copy.
- The knobs belong to the composition, not the grid position: moving a slot keeps them.
- **Map MIDI to Slot** in a slot's right-click menu opens MIDI Mapping and waits for a note or knob that launches this slot.

### MIDI for layers

Right-click a layer fader (**A** to **D**) or the **M** fader, choose **Learn MIDI** and move a knob or fader on your controller. **Clear MIDI Binding** in the same menu removes it. MIDI Mapping lists the bindings with range, invert and damping.

## Slot Output

See how the slots play on a stage. A composition marked as slot output shows what the grid plays, wherever it is nested: put it on the screens of a 3D stage, open the stage, and the screens change with every slot you launch.

1. Make a composition for the program, at the size of the screens' picture (3840 × 800 for a row of eight screens).
2. Right-click it in the Media panel and choose **Use as Slot Output**. It now carries a **Slot** badge. The same entry switches it off.
3. Nest it on the screens of the stage, as you nest any composition, and crop each screen to its part of the picture.
4. Open the stage, switch to the Slot Grid and set **Preview** to the stage. Launch slots: the preview keeps showing the stage, and its screens show the slots.

<!-- picture pending: kind=editor-shot; shows=the preview of a 3D stage whose screens show the playing slots, with the Slot Grid below; callouts=1 Slot badge, 2 Preview, 3 Stage screens; state=a stage composition with a row of screens nesting a slot output composition, slots A1 and B2 playing, Preview set to the stage, the Media panel visible with the slot output composition; caption=1 — Slot badge: the composition marked as slot output. 2 — Preview: set to the stage. 3 — Stage screens: they show what the slots play. -->

**Slot badge** – marks the composition that shows the program. **Stage screens** – every place that nests it shows the layers with their faders, **M** and the crossfades. While no slot plays, the slot output shows its own clips, so put a still or a test pattern into it as the stage's resting picture. Slots fill its frame as they fill the output.

- A slot that plays the slot output composition itself shows its own clips.
- A slot that plays the stage cannot show itself on the stage's screens: inside that slot the screens stay empty.
- Outputs that follow the preview show the stage while it is open. Outputs set to a composition or a slot do not change.

**Tip:** rehearsing the cues and seeing them on the stage is one session: launch them with MIDI as usual, the stage follows.

## Limits

- 4 layers and 12 columns per deck. Decks have no fixed limit.
- At most eight slots with video or sound stay prepared at once.
- Only the top-level sound of a slot's composition plays.
- The slot output shows the live program only in the editor's preview and the outputs that follow it. Export, thumbnails and outputs set to a composition show its own clips.

## Technical details

Slot settings, decks and slot knobs are saved with the project. The **Preview** choice is kept per browser. How layers, rigs, crossfades and the slot output work inside: [Slot Grid internals](./Slot-Grid-Internals.md).

Related: [Timeline](./Timeline.md) · [MIDI Controller Panel](./MIDI-Controller-Panel.md) · [Composition settings](./Media-Compositions.md) · [Layouts and panels](./UI-Layouts.md)
