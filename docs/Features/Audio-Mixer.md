[Back to Audio](./Audio.md)

# Mixer and recording

## Tracks in the timeline

Every audio track header has a small mixer strip: **S** solo, **M** mute, a fader, pan, a meter, **Aux** for sends and **FX** for track effects. **R** arms the track for recording; the speaker beside it lets you hear the input.

## The mixer

Click **Audio** at the bottom of the window, or choose **View → Panels → Audio Mixer**. Each track is a tall strip with **Mute**, **Solo**, **R**, **In**, **Send**, pan and fader; the master stays on the right.

| I want to… | Do this |
|---|---|
| set the level | drag the fader; double-click for 0 dB |
| pan | drag the pan knob; double-click for the centre |
| put effects on the whole track | click **FX** on the strip: the effects open in their own window |
| send to a reverb bus | add a send, pick the bus, choose **Pre** or **Post** fader |
| keep the whole mix below 0 dB | tick **Limiter** on the master |

The meters show peak and average level, both channels of a stereo track, and how much a compressor or limiter holds back.

## Loud enough for YouTube?

Click **Master** in the timeline toolbar.

<figure class="docs-shot docs-shot--detail">

![The master settings: Limiter, True Peak −1, Target LUFS −14, + Add Effect, and Export Preflight with Check and Measure](./assets/audio/master.webp)

<figcaption>① <b>Limiter</b>. ② <b>True Peak</b>: the highest level the export may reach. ③ <b>Target LUFS</b>: how loud the export should be. ④ <b>Check</b> looks for problems in the routing. ⑤ <b>Measure</b> renders the export range and shows its loudness.</figcaption>
</figure>

**Measure** shows the loudness (LUFS), true peak and RMS. With a target set, the export is made that loud, by at most 24 dB more or less.
**Target LUFS** stays empty ("Off") until you type a value: then the export keeps its own loudness. Type the number and
press `Enter` or leave the field; a value outside −36 to −5 is set to the nearest end, an emptied field turns the target
off, and `Escape` brings back the value from before the edit (`CommittedNumberInput`, also used by **True Peak**).

## Record

1. Click **R** on one or more audio tracks.
2. Choose the microphone in **Settings → Audio**, or per track.
3. Click the record button in the timeline toolbar or in the mixer.
4. Click it again to stop. The take lands on the track at the start position, with its waveform.

With **In** and **Out** set, recording starts at In and stops at Out by itself (punch in).

Did the browser crash during a take? The mixer lists what was recorded so far; commit it or dismiss it.

## Settings → Audio

Input and output devices, latency, and what your browser supports. The output can go to another device where the browser allows it.

## Technical details

[Live Playback](./Audio-Internals.md#live-playback) · [Recording](./Audio-Processing-Internals.md#recording) · [Export](./Audio-Processing-Internals.md#export) · [Mixer Surface](./Audio-Workstation.md#mixer-surface)
