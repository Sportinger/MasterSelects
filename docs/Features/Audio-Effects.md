# Audio effects

Every audio effect in one place: what it does, its controls and how it starts. How to add, order and switch effects is on [Volume, fades and effects](./Audio-Clips.md#effects); the guide is [Sound: levels, fades and the mixer](./guides/sound.md).

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Compressor card in Properties, Effects, Audio of a voice clip while it plays: its curve, the gain reduction reading GR, Threshold dB −20, Ratio 4 and Makeup Gain dB 4](assets/audio/compressor-card.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 1013" aria-hidden="true" focusable="false">
<defs><marker id="compressor-card-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M71 754 L155 754" marker-end="url(#compressor-card-arrow)" />
<circle class="docs-shot-number" cx="71" cy="754" r="18" /><text x="71" y="754" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M71 801 L155 801" marker-end="url(#compressor-card-arrow)" />
<circle class="docs-shot-number" cx="71" cy="801" r="18" /><text x="71" y="801" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M71 988 L155 988" marker-end="url(#compressor-card-arrow)" />
<circle class="docs-shot-number" cx="71" cy="988" r="18" /><text x="71" y="988" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M453 575 L453 659" marker-end="url(#compressor-card-arrow)" />
<circle class="docs-shot-number" cx="453" cy="575" r="18" /><text x="453" y="575" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Threshold dB: where it starts to work. 2 — Ratio: how hard it works. 3 — Makeup Gain dB: brings the level back up. 4 — GR: how much it holds back right now.</figcaption>
</figure>

- **Threshold dB** and **Ratio** – the two controls that make the dynamics effects work.
- **Makeup Gain dB** – brings back the level a compressor takes away.
- **GR** – the live reading on Compressor, De-esser, Limiter, Noise Gate and Expander: how many dB the effect holds back while the film plays. Above it, a small curve shows what the effect does to loud and quiet sound.

**Tip:** many effects start switched in but silent. The effects marked "does nothing yet" in the table change the sound only once you turn their controls: **Ratio** on Compressor and De-esser, **Mix** on Delay, Reverb and Saturation, **Reduction dB** and **Mix** on Noise Reduction, **Ratio** and **Range dB** on Expander.

## The effects

| Effect | What it does | Main controls | When added |
|---|---|---|---|
| **Graphic EQ** | shapes the tone with a curve over the live spectrum | points on the curve, presets, **A**/**B** | flat |
| **Parametric EQ** | one bell: lifts or cuts one frequency | **Frequency Hz**, **Gain dB**, **Q** | flat |
| **High Pass** | removes rumble below a frequency | **Frequency Hz**, **Q** | 20 Hz, almost nothing |
| **Low Pass** | removes hiss above a frequency | **Frequency Hz**, **Q** | 22 000 Hz, almost nothing |
| **Normalize** | brings the whole clip to a set level | **Mode**, the targets | works in the export: peak at −1 dB |
| **Hum Notch** | cuts mains hum and its overtones | **Frequency Hz**, **Harmonics** | works: 50 Hz |
| **De-click** | smooths clicks and crackle | **Threshold**, **Ratio** | works |
| **Noise Reduction** | lowers steady noise between words | **Reduction dB**, **Mix** | does nothing yet |
| **Spectral Gate** | lowers quiet sound in one frequency band | **Reduction dB**, the band | does nothing yet |
| **Compressor** | evens out loud and quiet parts | **Threshold dB**, **Ratio** | does nothing yet |
| **De-esser** | tames sharp "s" sounds | **Frequency Hz**, **Threshold dB**, **Ratio** | does nothing yet |
| **Limiter** | cuts off peaks above a ceiling | **Ceiling dB**, **Input Gain dB** | cuts peaks above 0 dB |
| **Noise Gate** | silences sound below a level | **Threshold dB**, **Floor dB** | does nothing yet |
| **Expander** | makes quiet parts quieter | **Threshold dB**, **Ratio**, **Range dB** | does nothing yet |
| **Delay** | adds an echo | **Delay ms**, **Feedback**, **Mix** | does nothing yet |
| **Reverb** | adds a room | **Room Size**, **Decay Seconds**, **Mix** | does nothing yet |
| **Saturation** | adds warmth and grit | **Drive dB**, **Mix** | does nothing yet |
| **Pan** | moves the sound left or right | **Pan** | centre |
| **Polarity Invert** | flips the wave upside down | **Channel Mode** | works: all channels |
| **Mono Sum** | mixes all channels into one, on both sides | none | works |
| **Channel Swap** | swaps left and right | none | works |
| **Stereo Split** | plays one channel on both sides | **Source Channel** | works: left |
| **Audio Math** | changes the samples with nodes | **Open Nodes** | passes the sound unchanged |

**Volume** is not in the list: every clip has its own **Volume** card ([Volume](./Audio-Clips.md#volume)). The **Graphic EQ** and **Audio Math** have their own sections on [Volume, fades and effects](./Audio-Clips.md#the-eq).

## Options

Many effects share the same controls. They mean the same everywhere.

**Mix** – how much of the effect you hear: 0 is only the original, 1 only the effect. 0 to 1. It starts at 0 on Noise Reduction, Delay, Reverb and Saturation, and at 1 on the others.

**Threshold dB** – the level where the effect starts to work. Lower values make it work on more of the sound. −80 to 0 dB.

**Ratio** – how hard the effect works above the threshold: 2:1 is gentle, 4:1 clearly audible, 20:1 almost a wall. 1:1 to 20:1, default 1:1 (nothing happens).

**Knee dB** – how gently it starts around the threshold: 0 is sudden, higher values blend in. 0 to 40 dB.

**Attack ms** and **Release ms** – how fast the effect reacts and how fast it lets go. Short attack catches every peak but can sound flat; long release sounds smoother. Attack 0.1 to 500 ms, release 1 to 2000 ms.

**Makeup Gain dB** – lifts the level after Compressor or De-esser made it quieter. −24 to +24 dB, default 0.

**Frequency Hz** – the frequency the effect is set to. 20 to 22 000 Hz.

**Q** – how narrow the band is: low values are wide and gentle, high values narrow. From 0.1.

### Effect by effect

**Normalize** – **Mode** chooses what it measures: **Peak** (the loudest moment), **Rms** (the average level) or **Lufs** (loudness as you hear it). Each mode has its target: **Target Peak dB** −1, **Target RMS dB** −18, **Target LUFS** −23. **True Peak Ceiling dB** (−1) stops the result from clipping, **Max Gain dB** (0 to 60, default 24) limits how much it may change, and **Allow Boost** (on) lets it make quiet clips louder.

**Hum Notch** – set **Frequency Hz** to 50 (Europe) or 60 (America). **Harmonics** (1 to 8, default 2) is how many of the hum's tones it cuts: 2 means 50 and 100 Hz.

**De-click** – **Threshold** (0.01 to 1, default 0.35) sets how sharp a click must be; **Ratio** (default 4) how much it is smoothed.

**Noise Reduction** – raise **Reduction dB** (0 to 60) and **Mix** to hear it. **Threshold dB** (−60) is the noise level, **Sensitivity** (0.1 to 4, default 1) how eagerly it reacts.

**Spectral Gate** – lowers everything quieter than **Threshold dB** between **Low Frequency Hz** (250) and **High Frequency Hz** (5000) by **Reduction dB** (0 to 60, default 0).

**De-esser** – **Frequency Hz** (6500) is where the "s" sits; lower it for a deep voice.

**Limiter** – **Ceiling dB** (−24 to 0, default 0) is the highest level that gets through; everything above is cut off hard. **Input Gain dB** pushes the sound into it to make it louder, but too much distorts. For a gentle sound, a **Compressor** in front does most of the work.

**Noise Gate** – below **Threshold dB** the sound drops to **Floor dB** (−100 to 0, default −80). It starts at −120 dB, so nothing is gated until you raise it. The reset arrow sets −80 dB, the lowest the slider goes, and the gate then works.

**Expander** – raise **Ratio** above 1:1 and **Range dB** (0 to 80, default 0), how far quiet parts may drop; with either at its start value nothing happens.

**Delay** – **Delay ms** (1 to 2000, default 250) is the time to the echo, **Feedback** (0 to 0.95) how many repeats, **Tone Hz** (200 to 22 000, default 12 000) makes the repeats darker.

**Reverb** – **Room Size** and **Damping** run from 0 to 1 (both 0.35); **Decay Seconds** (0.1 to 12, default 1.2) is how long the room rings.

**Saturation** – **Drive dB** (0 to 36) is how hard it is pushed; **Tone Hz** (default 16 000) softens the top.

**Pan** – −1 is fully left, 1 fully right, 0 the centre.

**Polarity Invert** – **Channel Mode** is a text field: type **all**, **left** or **right**.

**Stereo Split** – **Source Channel** 0 is left, 1 is right; that channel plays on both sides.

## Where effects go

The same effects work on a clip ([Volume, fades and effects](./Audio-Clips.md#effects)), on a whole track and on the master ([Mixer and recording](./Audio-Mixer.md)). The top effect works first.

## Limits

- Keyframes work on clip effects only. Effects on a track or on the master have fixed values.
- **Audio Math** is only offered for clips.
- **Normalize** measures the whole sound first. You hear it in the export; while the film plays, the clip plays without it.
- Delay and Reverb ring on after the clip ends. In the export the tail is at least 2 s (Delay) and 3 s (Reverb), longer with more **Feedback** or **Decay Seconds**, at most 30 s.

## Technical details

Effect list, defaults and render paths: [Audio internals](./Audio-Internals.md#audio-effects) · Live and export processing: [Audio processing: inside](./Audio-Processing-Internals.md) · Where effect stacks live: [Audio architecture](./Audio-Workstation.md#where-audio-state-lives)
