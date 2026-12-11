[Back to Audio](./Audio.md)

# Volume, fades and effects

Click an audio clip. In Properties, open **Effects** and switch to **Audio**: **Volume**, **Speed Settings** and your effects.

<figure class="docs-shot">

![Two views of the Audio effects of a clip: on the left the open effect picker with a search field and tiles such as Pan, Normalize, Graphic EQ and De-click; on the right the cards Volume, Speed Settings and Compressor](./assets/audio/clip-effects.webp)

<figcaption>① Type to find an effect, or click a tile. ② <b>Level</b>. ③ <b>Mute</b>. ④ <b>Keep Pitch</b>. ⑤ Drag here to change the order. ⑥ Remove the effect; the blue tick beside it switches it off.</figcaption>
</figure>

## Volume

| I want to… | Do this |
|---|---|
| make it quieter or louder | drag **Level**: from silence (−60 dB) to +18 dB; type up to +64 dB |
| back to normal | the reset arrow: 0 dB |
| silence it but keep the level | **Mute** in the Volume card |
| fade in or out | set two keyframes on **Level** with the diamond; the curve shows on the clip. The yellow handles at the clip corners also fade, from silence up to the **Level** you set; change **Level** later and the fades follow |
| keep the pitch when the speed changes | **Keep Pitch** under **Speed Settings** (on by default) |

**Volume** and **Speed Settings** can be switched off with their blue tick like an effect: the values and keyframes stay.

## Effects

Click **+ Add Effect** at the top, type a name or click a tile. The effect lands at the end of the list.

| For | Effects |
|---|---|
| tone | **Graphic EQ**, **Parametric EQ**, **High Pass**, **Low Pass** |
| level | **Compressor**, **Limiter**, **Noise Gate**, **Expander**, **Normalize** (only in the export, not during playback) |
| voices | **De-esser**, **De-click**, **Hum Notch**, **Noise Reduction**, **Spectral Gate** |
| space and colour | **Reverb**, **Delay**, **Saturation** |
| channels | **Pan**, **Mono Sum**, **Channel Swap**, **Stereo Split**, **Polarity Invert** |
| your own maths | **Audio Math**: [below](#audio-math) |

- Drag the grip at the left of a card to change the order, or click the grip and choose **Move … earlier** or **later**.
- The blue tick switches an effect off, the red × removes it.
- Most values can have keyframes.

The same effects, except Audio Math, go on a whole track and on the master: [Mixer and recording](./Audio-Mixer.md).

## The EQ

The **Graphic EQ** draws its curve over the live spectrum of the sound. Drag the points, pick a preset, and compare two settings: **Store** one in **A** or **B**, then switch. The character list adds warmth: **clean**, **subtle** or **warm**.

## Audio Math

**Audio Math** changes the samples themselves with nodes. Add it, then click **Open Nodes**. It starts as Audio Input → Multiply → Audio Output with the value 1: set 0.5 and the sound gets half as loud. Add, Subtract, Min, Max, Clamp, Sin, Mix and more are in the node menu. A graph that is not fully wired lets the sound through unchanged.

## Speed and backwards

A faster or slower clip plays faster or slower sound. Backwards, speed curves and speeds below 0.25× or above 4× are rendered first and then play exactly as the export will sound.

## Technical details

[Audio effects inspector](./Audio-Internals.md#audio-effects-inspector) · [Audio Effects](./Audio-Internals.md#audio-effects) · [Audio Math Graph](./Audio-Internals.md#audio-math-graph) · [Live Playback](./Audio-Internals.md#live-playback)
