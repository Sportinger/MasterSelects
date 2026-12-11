# Tempo and metronome

The tempo track gives your timeline bars and beats. Clips snap to the beat, MIDI follows tempo changes, and a metronome clicks along while you play.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The timeline with the Rulers menu open and Bars + Beats and Tempo ticked; under the time ruler the bar numbers and the Tempo lane with the flags 4/4 - BPM = 120 and a 90 BPM flag reached by a ramp, the bar grid behind a video clip and a MIDI clip](assets/audio/tempo-rulers.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 308" aria-hidden="true" focusable="false">
<defs><marker id="tempo-rulers-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M914 23 L914 107" marker-end="url(#tempo-rulers-arrow)" />
<circle class="docs-shot-number" cx="914" cy="23" r="18" /><text x="914" y="23" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M212 285 L212 201" marker-end="url(#tempo-rulers-arrow)" />
<circle class="docs-shot-number" cx="212" cy="285" r="18" /><text x="212" y="285" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M508 285 L508 201" marker-end="url(#tempo-rulers-arrow)" />
<circle class="docs-shot-number" cx="508" cy="285" r="18" /><text x="508" y="285" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M952 22 L952 106" marker-end="url(#tempo-rulers-arrow)" />
<circle class="docs-shot-number" cx="952" cy="22" r="18" /><text x="952" y="22" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Rulers: shows the Bars + Beats and Tempo lanes. 2 — Tempo lane: one flag per tempo or time signature. 3 — Ramp from previous tempo: the sloped line glides to the next tempo. 4 — Metronome: the click and its settings.</figcaption>
</figure>

**Use it for:** cutting picture to music · writing MIDI in bars · a click to play or record along.

- **Rulers** – shows the **Bars + Beats** and **Tempo** lanes above the tracks.
- **Tempo lane** – one flag per tempo or time signature; right-click to add or change one.
- **Ramp from previous tempo** – glides to a new tempo instead of jumping.
- **Metronome** – a click that follows the tempo.

**Tip:** set the project tempo first, then write MIDI. Changing the tempo later keeps your notes on their bars.

## Try it

1. Click **Rulers** in the ruler header of the timeline and tick **Bars + Beats** and **Tempo**.
2. Right-click the first flag in the Tempo lane, choose **Change tempo** and type the tempo of your music.
3. Click **Metronome** and press play.

## Tempo flags

Each flag reads like `4/4 - BPM = 120`: time signature, then tempo. The first flag is the **project tempo**. It sits at the start of the timeline; you can change its tempo and time signature, but not move it, delete it or make it a ramp.

**Add tempo change** – right-click an empty place in the Tempo lane. The flag lands on the nearest bar with the tempo that already plays there and its tempo field open, so you can type at once; **Esc** leaves it unchanged. **Add time signature change** does the same for the time signature.

**Change tempo** – right-click a flag. BPM always counts quarter notes, also in 6/8: at 120 BPM a quarter lasts half a second. 20 to 999 BPM; a higher or lower number is set to the nearest limit. A new composition starts at 60 BPM in 4/4, so a bar lasts exactly 4 seconds.

**Change time signature** – how beats are grouped into bars and which note is counted: 6/8, 3/4, 7/8 … The top number goes up to 32, the bottom number is 1, 2, 4, 8, 16 or 32; another bottom number is not accepted. Default 4/4.

**Ramp from previous tempo** – the tempo glides from the previous flag to this one instead of jumping: an accelerando or a ritardando. The lane draws a sloped dashed line across the glide, rising or falling, and the flag gets an arrow. Off by default.

**Delete** – removes the flag.

**Move a flag** by dragging it. It snaps to bars; hold **Alt** to place it freely.

A flag belongs to its bar, not to a second. When you change an earlier tempo, turn a flag into a ramp or delete an earlier flag, the later flags move in time so that they stay on their bars.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 680 222" role="img" aria-labelledby="tempo-ramp-title">
<title id="tempo-ramp-title">Beat lines from 60 BPM to a 120 BPM flag at bar 3. With a jump the beats stay one second apart until the flag at 8 seconds. With a ramp the beats get closer and the flag arrives at about 5.3 seconds.</title>
<text x="50" y="32">Jump</text>
<rect class="docs-diagram-lane" x="50" y="40" width="600" height="50" />
<line x1="110" y1="58" x2="110" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="170" y1="58" x2="170" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="230" y1="58" x2="230" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="290" y1="40" x2="290" y2="90" stroke="currentColor" stroke-width="2" />
<line x1="350" y1="58" x2="350" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="410" y1="58" x2="410" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="470" y1="58" x2="470" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="530" y1="40" x2="530" y2="90" stroke="currentColor" stroke-width="2" />
<line x1="560" y1="58" x2="560" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="590" y1="58" x2="590" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="620" y1="58" x2="620" y2="90" stroke="currentColor" stroke-width="1" />
<line x1="650" y1="40" x2="650" y2="90" stroke="currentColor" stroke-width="2" />
<line class="docs-diagram-playhead" x1="530" y1="36" x2="530" y2="90" />
<text x="536" y="54">120 BPM</text>
<text x="50" y="132">Ramp from previous tempo</text>
<rect class="docs-diagram-lane" x="50" y="140" width="600" height="50" />
<line x1="105.2" y1="158" x2="105.2" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="153.3" y1="158" x2="153.3" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="196.5" y1="158" x2="196.5" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="236" y1="140" x2="236" y2="190" stroke="currentColor" stroke-width="2" />
<line x1="272.6" y1="158" x2="272.6" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="306.9" y1="158" x2="306.9" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="339.3" y1="158" x2="339.3" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="370" y1="140" x2="370" y2="190" stroke="currentColor" stroke-width="2" />
<line x1="400" y1="158" x2="400" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="430" y1="158" x2="430" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="460" y1="158" x2="460" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="490" y1="140" x2="490" y2="190" stroke="currentColor" stroke-width="2" />
<line x1="520" y1="158" x2="520" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="550" y1="158" x2="550" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="580" y1="158" x2="580" y2="190" stroke="currentColor" stroke-width="1" />
<line x1="610" y1="140" x2="610" y2="190" stroke="currentColor" stroke-width="2" />
<line x1="640" y1="158" x2="640" y2="190" stroke="currentColor" stroke-width="1" />
<line class="docs-diagram-playhead" x1="370" y1="136" x2="370" y2="190" />
<text x="376" y="154">120 BPM</text>
<text x="50" y="212" text-anchor="middle" class="docs-diagram-muted">0 s</text>
<text x="350" y="212" text-anchor="middle" class="docs-diagram-muted">5 s</text>
<text x="650" y="212" text-anchor="middle" class="docs-diagram-muted">10 s</text>
</svg>
<figcaption>Project tempo 60 BPM, a flag with 120 BPM on bar 3. Long lines are bars, short lines beats. Top: a jump, the tempo changes at the flag. Bottom: a ramp, the beats get closer and bar 3 arrives sooner.</figcaption>
</figure>

## What follows the tempo

**MIDI follows, picture and sound do not.** When you change the tempo, MIDI clips, their notes and their controller lanes move with it, so a melody written at 120 stays on its bars at 100. Video, audio and image clips keep their place in seconds: a film edit never moves because a tempo changed. The tempo change and the moved MIDI are one undo step.

**A time signature change moves nothing.** It only regroups the beats into bars. Only a tempo change makes notes longer or shorter.

## Grid and snapping

With **Bars + Beats** on, the grid behind the clips shows bars and beats instead of seconds. **Grid resolution** sets how fine it gets: click the **+** at the right of the **Bars + Beats** row in **Rulers** and choose **Bar**, **Beat**, **1/8**, **1/16**, **1/8 triplet** or **1/16 triplet**. Default **Beat**.

When you zoom out, the finer lines disappear first, then the beats, then more and more bars (every 2nd, 3rd …). Clips snap only to the lines you can see. Snapping follows the magnet button (**Snapping**) in the toolbar; **Shift** snaps while it is off, **Alt** never snaps.

### In the piano roll

The piano roll has its own **Snap** button and **Grid division**, because notes are usually placed much finer than clips. Snap is on and the division is **1/16** at first. With Snap on, a note always lands on the nearest line you can see; a plain click draws a note exactly one grid step long. When you move several notes, only the one you grab snaps, the others keep their distance. **Alt** places freely, **Shift** snaps while Snap is off.

The piano roll also shows the Tempo lane above its bars, read-only. It follows **Rulers > Tempo**.

## Metronome

**Metronome** – the button next to **Rulers**. Clicks on every counted beat while the timeline plays: quarters in 4/4, eighths in 6/8. Off by default. The first beat of a bar is higher and louder.

The small arrow beside it opens the settings:

**Volume** – how loud the click is. 0 to 100 %, default 60 %.

**Every beat** or **Bars only** – click on each beat, or only on the first beat of each bar. Default **Every beat**.

The click follows tempo changes, ramps and time signatures. You hear it only in the editor: it never reaches the mixer, the master meters or an export. It is silent while the timeline plays faster or slower than normal speed.

## Limits

- Tempo 20 to 999 BPM; time signatures up to 32 beats in a bar.
- There is always one tempo: the project tempo cannot be deleted.
- The click is silent at playback speeds other than normal.
- Audio and video never stretch to a tempo change.

## Technical details

The tempo map, the lanes you show and the active lane are saved with each composition. Tempo edits are undo steps; showing or hiding a lane is not. The metronome settings, the grid resolution and the piano roll's Snap and Grid division are your own settings in this browser, not part of the project.

How the tempo map, ramps, snapping and the click work inside: [Tempo internals](./Tempo-Internals.md). Notation on the timeline: [Score Tracks](./Score-Tracks.md).
