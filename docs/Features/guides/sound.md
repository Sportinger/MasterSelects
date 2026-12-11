# Sound: levels, fades and the mixer

Fade the music in and out, put it under the voice and make the export loud enough. It takes about ten minutes.

You need a film with a voice clip and a music clip on two audio tracks.

## 1. Fade the music in and out

<figure class="docs-shot docs-clip">
<video src="../assets/audio/clips/drag-fade-handles.mp4" poster="../assets/audio/clips/drag-fade-handles.webp" width="1280" height="182" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer moves onto a music clip, the yellow fade handles appear in its top corners; it drags the left one into the clip, then the right one, and the fade curves show on the waveform"></video>
<figcaption>1 — Fade handle: drag it into the clip. 2 — Fade curve: the level over time.</figcaption>
</figure>

With the Select tool, point at the music clip (zoom in on a short one). A small yellow **Fade handle** shows at each top corner. Drag the left one into the clip for a fade-in, the right one for a fade-out. The **Fade curve** on the clip shows the level over time. The fade runs up to the clip's normal level, so set the level of the music in the next step, with the track.

## 2. Balance the tracks

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Audio layout with the Audio Mixer: one strip for the voice track, one for the music track and the Master strip, their meters moving while the film plays](../assets/audio/sound-mixer.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="sound-mixer-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M425 525 L425 609" marker-end="url(#sound-mixer-arrow)" />
<circle class="docs-shot-number" cx="425" cy="525" r="18" /><text x="425" y="525" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M59 561 L143 561" marker-end="url(#sound-mixer-arrow)" />
<circle class="docs-shot-number" cx="59" cy="561" r="18" /><text x="59" y="561" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M233 446 L233 530" marker-end="url(#sound-mixer-arrow)" />
<circle class="docs-shot-number" cx="233" cy="446" r="18" /><text x="233" y="446" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Audio: opens the mixer. 2 — Fader: the level of the whole track. 3 — Meter: how loud it plays.</figcaption>
</figure>

Click **Audio** at the bottom of the window. The mixer opens below the timeline, one strip per track. Play the film and drag the **Fader** of the music track down until it sits under the voice; −12 dB is a good start. Watch the **Meter**. Double-click a fader for 0 dB.

## 3. Make the voice clearer

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![Properties, Effects, Audio of the voice clip: + Add Effect is open, comp is typed into the search and the Compressor tile is shown](../assets/audio/sound-compressor-picker.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 863" aria-hidden="true" focusable="false">
<defs><marker id="sound-compressor-picker-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M84 190 L168 190" marker-end="url(#sound-compressor-picker-arrow)" />
<circle class="docs-shot-number" cx="84" cy="190" r="18" /><text x="84" y="190" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M72 322 L156 322" marker-end="url(#sound-compressor-picker-arrow)" />
<circle class="docs-shot-number" cx="72" cy="322" r="18" /><text x="72" y="322" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — + Add Effect: opens the list. 2 — Compressor: evens out the voice.</figcaption>
</figure>

Click the voice clip, then **+ Add Effect** and **Compressor**. Set **Ratio** to about 4:1 and lower **Threshold dB** until loud words get a little quieter. A **De-esser** after it tames sharp "s" sounds.

## 4. Make the export loud enough

<figure class="docs-shot">

<div class="docs-shot-stage">

![The master settings under Master in the timeline toolbar: Limiter ticked, True Peak −1, Target LUFS −14, + Add Effect and Export Preflight with Check, Measure and the measured LUFS, true peak and peak](../assets/audio/sound-master.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 926" aria-hidden="true" focusable="false">
<defs><marker id="sound-master-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M23 42 L107 42" marker-end="url(#sound-master-arrow)" />
<circle class="docs-shot-number" cx="23" cy="42" r="18" /><text x="23" y="42" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M33 195 L117 195" marker-end="url(#sound-master-arrow)" />
<circle class="docs-shot-number" cx="33" cy="195" r="18" /><text x="33" y="195" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M33 332 L117 332" marker-end="url(#sound-master-arrow)" />
<circle class="docs-shot-number" cx="33" cy="332" r="18" /><text x="33" y="332" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M896 611 L896 695" marker-end="url(#sound-master-arrow)" />
<circle class="docs-shot-number" cx="896" cy="611" r="18" /><text x="896" y="611" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Master: opens the master settings. 2 — Limiter: keeps peaks below the ceiling. 3 — Target LUFS: how loud the export should be. 4 — Measure: shows the loudness.</figcaption>
</figure>

Click **Master** in the timeline toolbar and tick **Limiter**. Type the loudness you want into **Target LUFS**; the −14 it shows at first is only a suggestion and is not used until you type a value. The export then comes out at that loudness. **Measure** shows how loud the export range is now.

## I want to…

| I want to… | Do this |
|---|---|
| silence a clip but keep its level | **Mute** in its **Volume** card |
| lower one cough | mark it on the clip and pull its line down: [Edit sound on the timeline](../Timeline-Audio-Regions.md) |
| make one clip quieter or louder | **Level** in its **Volume** card: [Volume](../Audio-Clips.md#volume) |
| lower the music only while someone speaks | **Level** keyframes on the music clip |
| put one reverb on several tracks | a send to a reverb bus: [Mixer and recording](../Audio-Mixer.md) |
| hear one track alone | **S** on its header or **Solo** in the mixer |
| remove long pauses | **Silence Cleanup**: [Waveforms, spectrum and repair](../Audio-Detail.md#clean-up) |

**Go deeper:** [Volume, fades and effects](../Audio-Clips.md) · [Audio effects](../Audio-Effects.md) · [Mixer and recording](../Audio-Mixer.md) · [Audio](../Audio.md)
