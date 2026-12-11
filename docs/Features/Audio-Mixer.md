[Back to Audio](./Audio.md)

# Mixer and recording

## Tracks in the timeline

With **Show advanced audio layer controls** on (the eye button at the divider between video and audio tracks; on in the Video and Audio layouts), every audio track header has a small mixer strip: **S** solo, **M** mute, pan, a meter, **Aux** for sends and **FX** for track effects, and a fader on tall tracks. **R** arms the track for recording.

## The mixer

Click **Audio** at the bottom of the window, or choose **View → Panels → Audio Mixer**. Each track is a tall strip with **Mute**, **Solo**, **R**, **Send**, pan and fader; the master stays on the right.

| I want to… | Do this |
|---|---|
| set the level | drag the fader; double-click for 0 dB |
| pan | drag the pan slider; double-click for the centre |
| put effects on the whole track | click **FX** on the strip: the effects open in their own window |
| keep the exported mix below the **True Peak** value | tick **Limiter** on the master; it works in the export, not during playback |

The meters show peak and average level and both channels of a stereo track. How much a compressor or limiter holds back shows in its effect card.

## Loud enough for YouTube?

Click **Master** in the timeline toolbar. Its first row, **Volume**, opens hidden under the timeline ruler; set the master volume on the master strip of the **Audio Mixer** instead.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The master settings: Limiter, True Peak −1, Target LUFS set to −16, + Add Effect, and Export Preflight with Check and Measure](./assets/audio/master.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 451" aria-hidden="true" focusable="false">
<defs><marker id="master-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M23 22 L107 22" marker-end="url(#master-arrow)" />
<circle class="docs-shot-number" cx="23" cy="22" r="18" /><text x="23" y="22" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M23 60 L107 60" marker-end="url(#master-arrow)" />
<circle class="docs-shot-number" cx="23" cy="60" r="18" /><text x="23" y="60" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M23 103 L107 103" marker-end="url(#master-arrow)" />
<circle class="docs-shot-number" cx="23" cy="103" r="18" /><text x="23" y="103" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M494 429 L494 345" marker-end="url(#master-arrow)" />
<circle class="docs-shot-number" cx="494" cy="429" r="18" /><text x="494" y="429" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M572 429 L572 345" marker-end="url(#master-arrow)" />
<circle class="docs-shot-number" cx="572" cy="429" r="18" /><text x="572" y="429" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — <b>Limiter</b>. 2 — <b>True Peak</b>: the highest level the export may reach. 3 — <b>Target LUFS</b>: how loud the export should be; empty ("Off") until you type a value. 4 — <b>Check</b> looks for problems in the routing. 5 — <b>Measure</b> renders the export range and shows its loudness.</figcaption>
</figure>

**Measure** shows the loudness (LUFS), true peak and sample peak.

**Target LUFS** stays empty ("Off") until you type a value, and the export keeps its own loudness. Type a number and press **Enter** or click elsewhere: a value outside −36 to −5 is set to the nearest end, an empty field turns the target off, and **Escape** brings back the value from before. **True Peak** takes typed values the same way. With a target set, the export is made that loud, by at most 24 dB more or less.

## Record

1. Click **R** on one or more audio tracks.
2. Choose the microphone in **Edit → Settings... → Audio**.
3. Click the record button in the timeline toolbar.
4. Click it again to stop. The take lands on the track at the start position, with its waveform.

With **In** and **Out** set, recording starts at In (when the playhead is before it) and stops at Out by itself (punch in).

Did the browser crash during a take? The mixer lists what was recorded so far; **Add** puts it into the project, **X** dismisses it.

## Audio settings

**Edit → Settings... → Audio** holds the input and output devices, latency, and what your browser supports. The output can go to another device where the browser allows it.

## Technical details

[Live Playback](./Audio-Internals.md#live-playback) · [Recording](./Audio-Processing-Internals.md#recording) · [Export](./Audio-Processing-Internals.md#export) · [Mixer Surface](./Audio-Workstation.md#mixer-surface)
