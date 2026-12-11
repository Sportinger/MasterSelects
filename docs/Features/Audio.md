# Audio

Sound plays with the picture. Set the level of a clip, fade it, put effects on it, and balance the tracks in the mixer.

<figure class="docs-shot">

![The Audio layout: the timeline with the tracks Sound and Music and their waveforms at the top, the Audio Mixer with two track strips and the Master strip below](./assets/audio/audio-main.webp)

<figcaption>① With the advanced audio layer controls on, each audio track has its buttons: solo, mute, record, sends, effects. ② A sound clip with its waveform. ③ The fader of a track in the mixer. ④ The master with its limiter and loudness check. ⑤ <b>Audio</b> opens this layout.</figcaption>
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
