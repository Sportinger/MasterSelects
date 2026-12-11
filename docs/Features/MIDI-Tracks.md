# MIDI tracks and Piano Roll

A MIDI track plays notes with a built-in instrument; you write the notes in the Piano Roll. Good for a melody under a title, a beat for a cut, or sound effects for an animation.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Piano Roll window of a MIDI clip with an eight-note melody: toolbar with Pointer, Eraser and Select, Snap and the grid 1/16, Controllers, the keyboard at the left, the ruler with the Start and End flags and the Velocity lane with one bar per note](assets/audio/piano-roll.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 593" aria-hidden="true" focusable="false">
<defs><marker id="piano-roll-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M25 120 L25 36" marker-end="url(#piano-roll-arrow)" />
<circle class="docs-shot-number" cx="25" cy="120" r="18" /><text x="25" y="120" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M115 115 L115 31" marker-end="url(#piano-roll-arrow)" />
<circle class="docs-shot-number" cx="115" cy="115" r="18" /><text x="115" y="115" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M172 119 L172 35" marker-end="url(#piano-roll-arrow)" />
<circle class="docs-shot-number" cx="172" cy="119" r="18" /><text x="172" y="119" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M839 115 L839 31" marker-end="url(#piano-roll-arrow)" />
<circle class="docs-shot-number" cx="839" cy="115" r="18" /><text x="839" y="115" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M128 514 L44 514" marker-end="url(#piano-roll-arrow)" />
<circle class="docs-shot-number" cx="128" cy="514" r="18" /><text x="128" y="514" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Pointer: draw, move and resize notes. 2 — Snap: notes land on the grid. 3 — Grid division: the grid step. 4 — Controllers: shows the lanes below. 5 — Velocity: how hard each note is played.</figcaption>
</figure>

- **Pointer** – drag on the grid to draw a note, drag a note to move it, drag its right end to make it longer.
- **Snap** and **Grid division** – notes land on the grid, 1/16 at first.
- **Controllers** – shows the lanes under the notes; **Velocity** sets how hard each note is played.

**Tip:** you hear a note when you draw it or grab it, so you can find the pitch by ear.

## Try it

1. Right-click a track header and choose **+ Add MIDI Track**.
2. Pick the **MIDI Pencil** tool in the timeline toolbar and drag on the new track. A clip called "MIDI Clip" appears; a plain click makes it 4 seconds long.
3. Double-click the clip. The **Piano Roll** opens in its own window.
4. Drag on the grid to draw a few notes and press **Space** to hear them.

## Options

### The MIDI track

A new track is called "MIDI 1", "MIDI 2" and so on, and plays a grand piano. Its header has **S** and **M** to solo and mute it and the **♪** list to switch between **Simple Synth** and **Wavetable Synth**. With the eye button on the divider above the audio tracks (**Show advanced audio layer controls**) the header also shows pan, fader, meter, **Aux** and **FX**, as on an audio track. MIDI tracks also have a strip in the Audio Mixer ([Mixer and recording](./Audio-Mixer.md)). The instrument belongs to the track: every clip on it plays the same sound.

### MIDI clips

**MIDI Pencil** – the timeline tool that draws a new, empty clip on a MIDI track: drag for its length, click for 4 seconds. It has no key by default; you can give it one in the shortcut settings.

**Glue** – the timeline tool that joins a MIDI clip with the next clip on its track; **Alt**-click glues all clips after it.

Trim a MIDI clip like any clip: the notes stay where they are, and notes you trimmed away come back when you pull the edge out again. A split makes two clips; each note goes to the side where it starts, also the notes trimmed out of view: they come back when you pull that part's edge out. Right-click a clip and choose **Rename** to name it. MIDI clips may overlap. They follow the tempo of the film ([What follows the tempo](./Tempo-And-Metronome.md#what-follows-the-tempo)).

### Instrument

Click the MIDI track: Properties opens on **Instrument**. **Synth** chooses the kind:

**Simple Synth** – a small synthesizer you shape yourself.

- **Preset** loads a starting point: Sub Bass, Acid Bass, Pluck, Warm Pad, Bright Lead, Strings, Organ, Wobble Bass and the sound effects SFX Whoosh, SFX Hit, SFX Punch (Thump), SFX Click, SFX Glass and SFX Zap ([Synth sounds for animation](./Audio-Stems-Midi.md#synth-sounds-for-animation)). **Save…** keeps your own sound as a preset in this browser, not in the project.
- **Oscillator** – the raw tone. **Waveform** is Triangle, Sine, Sawtooth, Square or Noise. **Gain** is its level, 0 to 1. **Bend Rng** is how far Pitch Bend reaches, 0 to 24 semitones, default 2. **Pitch Env** (−48 to 48 semitones, default 0) makes the pitch jump at the start of a note and **Pitch Dec** (up to 4 s) is how fast it glides back.
- **Filter** – **Enabled** switches it on. **Type** is Lowpass, Highpass or Bandpass. **Cutoff** (20 to 18 000 Hz) is where it cuts, **Res** (0.1 to 24) adds a ring at that point, **Env Amt** (−8000 to 8000 Hz) lets each note open or close the filter, **Key Trk** (0 to 1) makes high notes brighter.
- **Amp Envelope** and **Filter Envelope** – how a note starts and ends: **Attack**, **Decay** and **Release** up to 4 s, **Sustain** 0 to 1.
- **LFOs** – **+ Add LFO** adds a slow wobble: **Target** is Pitch (vibrato), Filter (wobble) or Amp (tremolo); **Rate** 0.01 to 20 Hz; **Depth** how strong.
- **Mod Matrix** – **+ Add Route** lets one source move another control by **Amount** (−1 to 1).

**Wavetable Synth** – real recorded instruments. Tick **Percussion** for drums: **Drum Kit** then offers the **Standard Kit**. Otherwise **Program** picks one of 20: Acoustic Grand Piano (default), Electric Piano 1, Vibraphone, Marimba, Drawbar Organ, Church Organ, Acoustic Guitar (steel), Electric Guitar (clean), Acoustic Bass, Electric Bass (finger), Synth Bass 1, Violin, String Ensemble 1, Choir Aahs, Trumpet, French Horn, Alto Sax, Flute, Lead 2 (sawtooth) and Pad 2 (warm). **Gain** sets its level, 0 to 1, default 0.8. Each instrument loads the first time you use it, up to about 4 MB.

The **Controls**, **Effects** and **Sends** tabs work as on an audio track ([Audio effects](./Audio-Effects.md)).

### Piano Roll

Double-click a MIDI clip to open it. Each clip has its own window; a second double-click brings it to the front.

**Pointer** – draws, moves and resizes notes; a drag sets the length. Right-click a note to delete it. Key **1**.

**Eraser** – click or swipe over notes to delete them. Key **2**.

**Select** – drag a frame around notes to select them, drag them to move them. **Shift**-click adds or removes one note. Copy, cut and duplicate work on the selection. Key **3**.

**Snap** – notes land on the grid. On at first; how it behaves while you drag: [In the piano roll](./Tempo-And-Metronome.md#in-the-piano-roll).

**Grid division** – **Bar**, **Beat**, **1/8**, **1/16** (default), **1/8 triplet** or **1/16 triplet**.

**Controllers** – shows or hides the lanes under the notes. The **Controller lane** list picks one: **Velocity**, **Cutoff (CC74)**, **Mod Wheel (CC1)**, **Expression (CC11)** or **Pitch Bend**. In **Velocity**, drag a bar up or down; with several notes selected they change together. A new note has velocity 102. In the other lanes, click to add a point, drag to move it and right-click to delete it. Drag the top edge of the area to make it taller.

**Start** and **End** – the flags in the ruler move the start of the clip and its end. Dragging elsewhere in the ruler moves the playhead.

Faint notes in the background are notes of other MIDI clips at the same time, on any track; they cannot be edited here. Notes you trimmed out of the clip show dimmed outside **Start** and **End**. **Ctrl** with the mouse wheel zooms in time, **Ctrl+Shift** with the wheel makes the notes taller or flatter; the scrollbars have zoom buttons as well.

| Key | Does |
|---|---|
| **1**, **2**, **3** | Pointer, Eraser, Select |
| **Space** | play or pause |
| **Ctrl+C**, **Ctrl+X**, **Ctrl+V** | copy, cut, paste at the playhead |
| **Ctrl+D** or **Ctrl+B** | duplicate right after the selection |
| **Delete**, **Backspace** | delete the selected notes |
| **Ctrl+Z** / **Ctrl+Shift+Z**, **Ctrl+Y** | undo / redo |

On a phone the piano roll opens under **Editors › Piano roll**: [Phone Editor](./Phone-Editor.md#landscape-editors).

## Limits

- MIDI files (.mid) cannot be imported or exported yet, and notes cannot be recorded from a MIDI keyboard; **R** on a MIDI track does not record.
- MIDI clips sound only at normal speed and forward; scrubbing is silent.
- The controller lanes (Cutoff, Mod Wheel, Expression, Pitch Bend) change the sound of the **Simple Synth**; the Wavetable Synth ignores them.
- The Wavetable instruments load from the site the first time. If that fails, the track stays silent without a message.
- If the browser blocks pop-up windows, the double-click opens nothing; allow pop-ups for the site.
- To turn a recording into notes: [Music to MIDI](./MuScriptor.md). To play live with your instrument: [Live Notes](./Live-Notes.md).

## Technical details

Instrument kinds and the Simple Synth: [Audio internals](./Audio-Internals.md#simple-synth-sound-effects) · Tempo remap of notes: [Tempo internals](./Tempo-Internals.md) · Piano Roll window and undo: [Audio architecture](./Audio-Workstation.md#timeline-surface)
