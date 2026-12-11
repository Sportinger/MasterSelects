# Score Tracks

A score track holds sheet music on the timeline. Draw a score clip, double-click it, and write notes in a score window beside the editor: notes, rests, chords, ties, triplets and articulations. The window plays the sheet with a piano.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The score window of a score clip: a short melody in quarter and eighth notes on a treble staff in 4/4, one note selected in orange; above it the toolbar with Entry and Select, the note values, the accidentals, articulations, triplet and tie, Play and zoom](assets/audio/score-window.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 370" aria-hidden="true" focusable="false">
<defs><marker id="score-window-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M34 144 L34 60" marker-end="url(#score-window-arrow)" />
<circle class="docs-shot-number" cx="34" cy="144" r="18" /><text x="34" y="144" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M78 144 L78 60" marker-end="url(#score-window-arrow)" />
<circle class="docs-shot-number" cx="78" cy="144" r="18" /><text x="78" y="144" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M176 145 L176 61" marker-end="url(#score-window-arrow)" />
<circle class="docs-shot-number" cx="176" cy="145" r="18" /><text x="176" y="145" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M316 145 L316 61" marker-end="url(#score-window-arrow)" />
<circle class="docs-shot-number" cx="316" cy="145" r="18" /><text x="316" y="145" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M876 144 L876 60" marker-end="url(#score-window-arrow)" />
<circle class="docs-shot-number" cx="876" cy="144" r="18" /><text x="876" y="144" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — Entry: click places a note. 2 — Select: click a note to change it. 3 — Quarter note: one of the note values. 4 — Sharp: one of the accidentals. 5 — Play: plays the sheet.</figcaption>
</figure>

**Use it for:** a melody or a cue sheet next to the picture · writing down a part for musicians · sketching a theme to hear it.

- **Entry** – click on the staff and a note appears. **Select** – click a note to change it.
- **Quarter note** and the other note-value buttons – pick the length first; **Sharp**, flat and natural sit beside them.
- **Play** – hear what you wrote.

**Tip:** click a note or rest, then type the letters **a** to **g** to write on from the keyboard; **Shift** with a letter adds it to the chord.

## Try it

<figure class="docs-shot docs-clip">
<video src="assets/audio/clips/add-score-track.mp4" poster="assets/audio/clips/add-score-track.webp" width="1280" height="498" autoplay muted loop playsinline preload="none" aria-label="Screen recording: right-click on the Audio 1 track header, + Add Score Track; then the MIDI Pencil from the tool list draws a clip on the new Score 1 track"></video>
<figcaption>1 — MIDI Pencil: right-click the tool button and choose it, then drag on the score track.</figcaption>
</figure>

1. Right-click a track header and choose **+ Add Score Track**. The new track appears at the bottom of the audio tracks.
2. Pick the **MIDI Pencil** tool and drag across the score track. A plain click makes a clip 4 seconds long.
3. Double-click the clip. The score window opens with four empty measures.
4. Click into a measure to place quarter notes, then press **Play** in the window.

## The score track

A score track sits with the audio tracks and has a warm parchment colour until you give it a label colour. Its header has **M** and **S** like a MIDI track; it also shows pan, fader and track effects while the eye button on the divider above the audio tracks (**Show advanced audio layer controls**) is on, as it is in the standard layout. Because the timeline does not play score clips yet, these change only the sound of single notes while you write. Score clips may overlap on the track. You cannot drop video or sound files onto it.

Right-click the empty space below the last track header to add a track without aiming at an existing one.

## Options

The score window belongs to one clip: double-clicking the same clip again brings it to the front. Everything you write is saved into the clip, and **Ctrl+Z** undoes it in the window and in the main editor alike (**Ctrl+Shift+Z** or **Ctrl+Y** redoes).

### Tools

**Entry** – the note tool, active when the window opens. A faint ghost note follows the pointer; a click places a note of the chosen length. Click on a rest to replace it, on a note at the same pitch to replace that, on a note at another pitch to build a chord. A note that does not fit into the measure is split and tied into the next one. A blue line marks where the keyboard writes next. Shortcut **N**.

**Select** – click a note, rest, tie, accidental, articulation or triplet bracket to change it. Drag a note head up or down to change its pitch; each drag is one undo step. Shortcut **Esc**.

### Toolbar

**Whole note**, **Half note**, **Quarter note**, **Eighth note**, **Sixteenth note**, **Thirty-second note** – the buttons with the note symbols set the length of the next note, or of the selected one. Picking one also clears the dot and triplet mode. Default quarter. Numpad **6** to **1**.

**Toggle dot** – the **·** button makes the note half as long again. Shortcut **.**.

**Sharp**, **Flat**, **Natural** – **♯**, **♭** and **♮** for the next note or the selected one. Numpad **8**, **9**, **7**.

**Accent**, **Staccato**, **Tenuto** – **>**, **•** and **—** on the selected note. Numpad **/**, **\***, **-**.

**Triplet mode** – the **3** button: the next notes are written as triplets. Shortcut **T** or **Ctrl+3**.

**Tie to next note** – the **⌒** button ties the note to the next one of the same pitch. Numpad **Enter**.

**Play the score** – the **Play** button plays the whole sheet in the window; press it again to stop.

**Zoom out** and **Zoom in** – **−** and **+** zoom the sheet from 50 to 200 %; the percentage between them is **Reset zoom**. **Ctrl** with the wheel, **Ctrl+=**, **Ctrl+-** and **Ctrl+0** do the same.

Beams are set automatically from the time signature; there is no beam control.

### Keys

| Key | Does |
|---|---|
| **a**–**g** | writes that note after the selected one |
| **Shift**+**a**–**g** | adds that note to the chord |
| **r** | writes a rest; on a rest it replaces it |
| **↑** / **↓** | moves the selected note one step |
| **Ctrl**+**↑** / **↓** | moves it an octave |
| **Alt**+**↑** / **↓** | selects the next note in the chord |
| **←** / **→** | selects the previous or next note |
| **x** | flips the stem |
| **Space** | switches to Entry and writes on after the selected note |
| **Delete**, **Backspace** | removes the selected articulation, accidental, tie, triplet or note, in that order |

### Sound

Every note you click, write or move plays once, through the score track's fader, pan and effects. **Play** plays the sheet with the same grand piano, straight to the speakers: the track's fader and effects do not apply to it.

## Limits

- The timeline's own playback and the export do not play score clips; only the score window plays them.
- A sheet has four measures. A note that runs over the last barline adds one more; there is no other way to add measures.
- A new sheet is in 4/4 and C major and plays at 120 BPM. The window has no control to change the time signature, key or tempo, and it does not follow the [tempo track](./Tempo-And-Metronome.md).
- Splitting a score clip copies the whole sheet onto both halves.
- The sound is always the grand piano; a score track has no instrument choice and no Properties tabs, and it does not appear in the Audio Mixer.
- If the browser blocks pop-up windows, the double-click opens nothing; allow pop-ups for the site.

## Technical details

The notation is saved inside the clip with the project, also on copy and paste and in undo. Data model, rendering with VexFlow, the window and playback: [Score internals](./Score-Internals.md). The phone editor shows the same score window with touch buttons: [Phone editor](./Phone-Editor.md#sound-range-recording-and-notation).
