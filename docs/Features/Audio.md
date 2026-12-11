# Audio

Sound plays with the picture. Set the level of a clip, fade it, put effects on it, and balance the tracks in the mixer.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Audio layout: the timeline with the tracks Sound and Music and their waveforms at the top, the Audio Mixer with two track strips and the Master strip below](./assets/audio/audio-main.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="audio-main-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M61 212 L61 128" marker-end="url(#audio-main-arrow)" />
<circle class="docs-shot-number" cx="61" cy="212" r="18" /><text x="61" y="212" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M292 245 L292 161" marker-end="url(#audio-main-arrow)" />
<circle class="docs-shot-number" cx="292" cy="245" r="18" /><text x="292" y="245" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M258 561 L174 561" marker-end="url(#audio-main-arrow)" />
<circle class="docs-shot-number" cx="258" cy="561" r="18" /><text x="258" y="561" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M707 485 L791 485" marker-end="url(#audio-main-arrow)" />
<circle class="docs-shot-number" cx="707" cy="485" r="18" /><text x="707" y="485" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M314 614 L398 625" marker-end="url(#audio-main-arrow)" />
<circle class="docs-shot-number" cx="314" cy="614" r="18" /><text x="314" y="614" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>1 — With the advanced audio layer controls on, each audio track has its buttons: solo, mute, record, sends, effects. 2 — A sound clip with its waveform. 3 — The fader of a track in the mixer. 4 — The master with its limiter and loudness check. 5 — Audio opens this layout.</figcaption>
</figure>

## Try it

Step by step: [Sound: levels, fades and the mixer](./guides/sound.md).

1. Drag a song from the Media panel onto an audio track.
2. Click the clip. In Properties, open **Effects**, then **Audio**, and drag **Level** down a little.
3. Click **+ Add Effect** above it and choose **Reverb**.
4. Click **Audio** at the bottom of the window. The mixer opens below the timeline.
5. Drag the fader of the track and watch its meter while the film plays.

## What you can do with it

| Idea | How |
|---|---|
| **Make a voice clearer** | **De-esser**, **Compressor** and an **EQ** on the voice clip: [Volume, fades and effects](./Audio-Clips.md) |
| **Mute one cough** | mark the cough and pull its line down: [Edit sound on the timeline](./Timeline-Audio-Regions.md) |
| **Sing over the film** | arm a track and record: [Mixer and recording](./Audio-Mixer.md#record) |
| **Take the vocals out of a song** | right-click the clip in the timeline, **Stem Separation...**: [Stems, MIDI and synth sounds](./Audio-Stems-Midi.md) |
| **Remove long pauses from an interview** | **Silence Cleanup**: [Waveforms, spectrum and repair](./Audio-Detail.md#clean-up) |
| **Let a picture react to the music** | an [Audio Envelope](./Node-Parameter-Sources.md) drives any parameter |

## Find your way

| I want to… | Page |
|---|---|
| change level, fades, speed and effects of a clip | [Volume, fades and effects](./Audio-Clips.md) |
| balance tracks, use sends, the master and record | [Mixer and recording](./Audio-Mixer.md) |
| edit one piece of a clip | [Edit sound on the timeline](./Timeline-Audio-Regions.md) |
| see the spectrum, repair, clean up and bake | [Waveforms, spectrum and repair](./Audio-Detail.md) |
| look up one audio effect and its controls | [Audio effects](./Audio-Effects.md) |
| split a song, turn it into MIDI, make synth sounds | [Stems, MIDI and synth sounds](./Audio-Stems-Midi.md) |
| write notes, pick an instrument, use the Piano Roll | [MIDI tracks and Piano Roll](./MIDI-Tracks.md) |
| line up cameras by their sound | [Multicam](./Timeline-Multicam.md) |
| export the sound | [Export](./Export.md) |

**For developers:** [Audio internals](./Audio-Internals.md) · [Audio processing: inside](./Audio-Processing-Internals.md) · [Audio architecture](./Audio-Workstation.md) · [Audio Intelligence internals](./Audio-Intelligence-Internals.md)
