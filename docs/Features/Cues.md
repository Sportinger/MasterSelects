# Cues: markers, stop markers and MIDI

Run a show from the timeline. A **Marker** marks a moment, a **Stop Marker** pauses playback when the playhead gets there, and a key on your MIDI controller jumps to a marker or plays from it, learned with **Learn MIDI Note: Play From Marker** and its two siblings. Together they make a cue list: one key per cue, and the picture holds at the end of each cue until the next one.

All of it sits in the right-click menu of a marker. MIDI needs a controller, a browser with Web MIDI, and MIDI switched on (see [MIDI control](./MIDI-Control.md)).

<figure class="docs-shot">

<div class="docs-shot-stage">

![The timeline ruler with three markers at 2, 12 and 30 seconds, the middle one a stop marker with S on its head, and the right-click menu of the marker at 30 seconds open with Learn MIDI Note: Play From Marker and its learned note](assets/cues/cue-markers.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 336" aria-hidden="true" focusable="false">
<defs><marker id="cue-markers-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M80 236 L80 152" marker-end="url(#cue-markers-arrow)" />
<circle class="docs-shot-number" cx="80" cy="236" r="18" /><text x="80" y="236" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M320 236 L320 152" marker-end="url(#cue-markers-arrow)" />
<circle class="docs-shot-number" cx="320" cy="236" r="18" /><text x="320" y="236" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M673 188 L757 188" marker-end="url(#cue-markers-arrow)" />
<circle class="docs-shot-number" cx="673" cy="188" r="18" /><text x="673" y="188" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Marker: a moment on the timeline. 2 — Stop Marker: S on its head; playback pauses here. 3 — Learn MIDI Note: Play From Marker: the next key you press starts playback here.</figcaption>
</figure>

## Try it

1. Move the playhead to the start of your first cue and press **M**. A marker appears on the ruler.
2. At the end of the cue, add another marker, right-click it and choose **Enable Stop Marker**.
3. Right-click the first marker and choose **Learn MIDI Note: Play From Marker**. Press a key on your controller.
4. Stop playback and press the key. Playback starts at the first marker and pauses at the stop marker.

Repeat for every cue. Press the cue's key to go on.

## Options

### Markers

**M** – adds a marker at the playhead. In the After Effects shortcut preset it is **Numpad \*** or **Shift+8**. You can also right-click the ruler and choose **Add Marker**: it lands where you clicked.

**Move** – drag the marker along the ruler. With snapping on, it snaps to clip edges, the playhead and the In and Out points; hold **Alt** to drag freely, or **Shift** to snap while snapping is off. Basics of markers: [Play, zoom and mark](./Timeline-Navigation.md#markers).

**Color** – markers are blue. In the [Color workspace](./Color-Correction.md), the right-click menu of a clip has **Markers** with a choice of colours; it adds a marker in that colour at the playhead.

Point at a marker to see its time. Markers belong to the composition and are saved with the project.

### The marker menu

Right-click a marker. **Esc** or a click elsewhere closes the menu.

**Jump To Marker** – moves the playhead to the marker. If playback was running, it goes on from there.

**Play From Marker** – moves the playhead to the marker and plays.

**Jump To Marker And Stop** – stops playback and moves the playhead to the marker. Use it to reset a cue during a rehearsal.

**Enable Stop Marker** / **Disable Stop Marker** – turns the marker into a stop marker or back. The menu then says *Playback stops automatically when the playhead crosses this marker.*

**Delete Marker** – removes the marker and its MIDI keys.

### Stop Markers

A stop marker pauses playback when the playhead crosses it, also when you play backwards. Its head shows **S** instead of **M** with a faint amber glow, and its line, which shows when the pointer comes near, is striped. The playhead stops exactly on the marker.

Starting playback on a stop marker plays on past it, so the next cue starts where the last one held.

### MIDI keys on a marker

**Learn MIDI Note: Jump To Marker**, **Learn MIDI Note: Play From Marker** and **Learn MIDI Note: Jump To Marker And Stop** – each waits for the next key you press on your controller and ties it to that action of this marker. A marker can have all three, on three keys.

While it waits, right-click the marker again for **Cancel MIDI Learn**. A learned key shows in the menu with its channel and note, for example *Play From Marker: Ch 1 / C4 (60)*, with **Clear Play Binding**, **Clear Jump Binding** or **Clear Jump And Stop Binding** below it.

Use a key or a pad: marker actions take MIDI notes, not knobs or faders. A key that drives a marker stops driving anything else.

All marker keys are also listed in the **MIDI Mapping** panel, where you can test them without a controller: [MIDI control](./MIDI-Control.md#the-midi-mapping-panel).

## Limits

- On the computer you cannot type a marker name. Names set in the phone editor ([Phone editor](./Phone-Editor.md#pro-tools)) or by the AI chat show when you point at the marker.
- Marker keys act on the composition open in the timeline. A marker in another composition reacts once you open it.
- Stop markers act during playback only. Export renders past them.
- Marker keys work only while MIDI is on, in this browser tab.

## Technical details

Stop markers are checked in the playback loop between the last and the new playhead position. Marker MIDI bindings are stored on the marker in the project. See [Timeline internals](./Timeline-Internals.md) and [Editor window internals: MIDI Control](./UI-Panels-Internals.md#midi-control).
