# Sound: levels, fades and the mixer

Fade the music in and out, put it under the voice and make the export loud enough. It takes about ten minutes.

You need a film with a voice clip and a music clip on two audio tracks.

## 1. Fade the music in and out

<!-- picture pending: kind=doc-clip-operation; shows=the pointer drags the yellow handle at the top left corner of a music clip inward, then the right one; callouts=1 Fade handle, 2 Fade curve; state=music clip on an audio track, Select tool; caption=1 — Fade handle: drag it into the clip. 2 — Fade curve: the level over time. -->

With the Select tool, point at the music clip (zoom in on a short one). A small yellow **Fade handle** shows at each top corner. Drag the left one into the clip for a fade-in, the right one for a fade-out. The **Fade curve** on the clip shows the level over time. The fade runs up to the clip's normal level, so set the level of the music in the next step, with the track.

## 2. Balance the tracks

<!-- picture pending: kind=editor-shot; shows=the Audio Mixer with the strips of the voice and music tracks and the Master strip; callouts=1 Audio, 2 Fader, 3 Meter; state=Audio layout open, film playing; caption=1 — Audio: opens the mixer. 2 — Fader: the level of the whole track. 3 — Meter: how loud it plays. -->

Click **Audio** at the bottom of the window. The mixer opens below the timeline, one strip per track. Play the film and drag the **Fader** of the music track down until it sits under the voice; −12 dB is a good start. Watch the **Meter**. Double-click a fader for 0 dB.

## 3. Make the voice clearer

<!-- picture pending: kind=editor-shot; shows=the effect picker over the Audio effects of the voice clip, with the Compressor tile; callouts=1 + Add Effect, 2 Compressor; state=voice clip selected, picker open; caption=1 — + Add Effect: opens the list. 2 — Compressor: evens out the voice. -->

Click the voice clip, then **+ Add Effect** and **Compressor**. Set **Ratio** to about 4:1 and lower **Threshold dB** until loud words get a little quieter. A **De-esser** after it tames sharp "s" sounds.

## 4. Make the export loud enough

<!-- picture pending: kind=editor-shot; shows=the master settings opened from Master in the timeline toolbar; callouts=1 Master, 2 Limiter, 3 Target LUFS, 4 Measure; state=Target LUFS −14, Limiter on; caption=1 — Master: opens the master settings. 2 — Limiter: keeps peaks below the ceiling. 3 — Target LUFS: how loud the export should be. 4 — Measure: shows the loudness. -->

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
