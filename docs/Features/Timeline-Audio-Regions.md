[Back to Timeline](./Timeline.md)

# Edit sound on the timeline

Make one word quieter, mute a cough or put an effect on a single sentence, without cutting the clip.

<figure class="docs-shot">

![A waveform with a marked piece. A line in it sits lower and reads −10.3 dB.](./assets/timeline/audio-region.webp)

<figcaption>① The marked piece. ② Its level. ③ A handle for the fade.</figcaption>
</figure>

## Mark a piece

1. Choose **View → Audio Focus** and **Detailed Audio**.
2. Hold **Ctrl** and drag inside the waveform. A double-click marks the whole clip.
3. Drag the marked piece to move it, or its edges to resize it. Edits on it come along.

No Ctrl key at hand? Right-click the clip and choose **Mark Audio Region**, or press **Alt+R** for the selected clip. With In and Out set, only that part is marked. The arrow keys then move the piece, with **Shift** its end. **Esc** or a click beside it drops the mark.

## Change it

| I want to… | Do this |
|---|---|
| change the level | drag the horizontal line |
| fade the change in or out | drag the handles at its sides |
| mute, reverse, swap channels, make it mono | right-click the piece |
| add an effect only here | right-click, **Region FX** |
| cut it out or make it its own clip | right-click, **Cut** or **Split** |

Nothing is written to your file. All changes of a clip are listed under **Audio Edits** in Properties: switch them off, remove them or clear the list.

Trim the clip at an edge and only the mark goes away: an edit you already made, such as **Reverse**, stays where it was in the sound.

**Bake** writes them into a new WAV in the **Baked Audio** folder. **Unbake** goes back, as long as the original is still in the project.

The same buttons sit in the clip while a piece is marked. On a low track they fold into a small count such as **1/2**, so the clip stays visible. Click it to unfold them.

## Waveforms

The **View** menu offers **Compact**, **Detailed** and **Spectral Audio**. **Audio Region Markers** hides the marks, not the edits.

Fades over the whole clip are volume keyframes. Levels show in dB: 0 is unchanged, −6 is half. More: [Audio](./Audio.md), [Waveforms, spectrum and repair](./Audio-Detail.md).

## Technical details

[Audio regions and waveforms](./Timeline-Edit-Internals.md#audio-clips-and-regions)
