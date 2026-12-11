[Back to Audio](./Audio.md)

# Waveforms, spectrum and repair

Click **View** in the timeline toolbar and choose **Audio Focus**. Audio tracks get tall, video tracks stay small for orientation.

## Two views

| View | Shows |
|---|---|
| **Detailed Audio** | the waveform; stereo files show each channel |
| **Spectral Audio** | the spectrum of the sound over time |

In Audio Focus, **Ctrl**+drag (**Cmd** on a Mac) with the Select tool marks a part. In the waveform you change its level and effects: [Edit sound on the timeline](./Timeline-Audio-Regions.md). In the spectrum you mark a time and a pitch range and damp just that with **Mask**, for example a whistle in a voice.

## Clean up

These tools are in the **Audio Edits** tab of the clip in Properties.

<figure class="docs-shot docs-shot--detail">

![The Audio Edits tab: Repair Suggestions, Silence Cleanup with Analyze, Remove, Fill Tone, Threshold −50 dB and Min 0.32 s, and Transient Cleanup with Analyze and Soften](./assets/audio/audio-edits.webp)

<figcaption>① Find the quiet parts. ② Remove them. ③ Fill a marked part with room tone. ④ Soften the sharp peaks that <b>Analyze</b> found.</figcaption>
</figure>

| Tool | Does |
|---|---|
| **Silence Cleanup** | **Analyze** finds parts quieter than **Threshold** and longer than **Min**; **Remove** takes them out and the clip gets shorter; with **Ripple later clips** the clips after it move up |
| **Fill Tone** | fills a marked part with the room's own quiet sound |
| **Transient Cleanup** | **Analyze** finds short clicks and knocks, **Soften** makes them quieter |
| **Repair Suggestions** | fixes suggested from the loudness, frequency and phase of the clip; listen before you apply |

## Nothing is lost

Every change is a step in the **Audio Edits** tab of the clip. Switch a step off, delete it, or compare: **Preview Source** plays the file as it is, **Preview Stack** with all steps. The file itself never changes.

**Bake** at the top of the tab writes all steps into a new WAV file in the **Baked Audio** folder and puts it on the clip. The old file stays. **Unbake** goes back, as long as the original is still in the project.

## A picture in the sound

In **Spectral Audio** you can lay a picture into the spectrum: mark a part, select a picture in the Media panel and click **Img**. It becomes sound: bright parts sound, dark parts are quiet.

## Technical details

[Waveforms](./Audio-Processing-Internals.md#waveforms) · [Timeline Audio Editing](./Audio-Processing-Internals.md#timeline-audio-editing) · [Timeline Surface](./Audio-Workstation.md#timeline-surface)
