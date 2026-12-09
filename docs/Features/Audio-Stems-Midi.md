[Back to Audio](./Audio.md)

# Stems, MIDI and synth sounds

## Split a song

Right-click a song and choose **Stem Separation...**. The song is split into vocals, drums, bass and the rest. The stems land in the Media panel.

The clip then has an **S** at the bottom left. Click it and choose **Source**, **Vocals**, **Drums**, **Bass** or another stem: the clip plays that one, also while the film runs. Trim, effects and edits stay.

## Turn music into notes

Right-click a clip with music and choose **Music to MIDI...**. The [Native Helper](./Native-Helper.md) listens on your computer and writes MIDI tracks, one per instrument. Nothing is uploaded. It writes notes, not sound files. Setup: [MuScriptor Music-to-MIDI](./MuScriptor.md).

## Synth sounds for animation

The **Simple Synth** on MIDI tracks makes short sounds for motion: presets **Whoosh**, **Hit**, **Punch**, **Click**, **Glass** and **Zap**. A short note plays one; the note pitch moves it up or down.

| Control | Does |
|---|---|
| **Noise** | a waveform of noise, next to the usual shapes |
| **Pitch Env** and **Pitch Dec** | the pitch jumps at the start of a note and glides back: kicks, zaps, risers |
| filter **Type** | lowpass, highpass or bandpass |

## Technical details

[Stem Separation](./Audio-Internals.md#stem-separation) · [Music To MIDI](./Audio-Internals.md#music-to-midi) · [Simple Synth](./Audio-Internals.md#simple-synth-sound-effects)
