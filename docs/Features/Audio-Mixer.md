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

Click **Master** in the timeline toolbar.

<figure class="docs-shot docs-shot--detail">

![The master settings: Limiter, True Peak −1, Target LUFS with its placeholder −14, + Add Effect, and Export Preflight with Check and Measure](./assets/audio/master.webp)

<figcaption>① <b>Limiter</b>. ② <b>True Peak</b>: the highest level the export may reach. ③ <b>Target LUFS</b>: how loud the export should be, once you type a value; the −14 shown at first is not applied. ④ <b>Check</b> looks for problems in the routing. ⑤ <b>Measure</b> renders the export range and shows its loudness.</figcaption>
</figure>

**Measure** shows the loudness (LUFS), true peak and sample peak. **Target LUFS** applies only after you type a value: the −14 shown at first is not applied. With a target set, the export is made that loud, by at most 24 dB more or less.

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
