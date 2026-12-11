# Dissolve Transitions

Soft transitions that let one shot melt into the next instead of cutting. The calm, classic way to soften a cut or to show that time has passed.

![The harbour dissolving into the dancer on stage at 0 %, 25 %, 50 %, 75 % and 100 %](assets/transitions/crossfade.webp)

## Try it

1. Open the **Transitions** panel and drag **Dissolve** onto the cut between two clips. It starts as a **Crossfade** of 1 second.
2. Click the transition in the timeline. **Properties** shows its settings.
3. Drag an edge of the transition in the timeline, or change **Duration**, to make the blend longer or shorter.

A transition uses a little of the footage trimmed off each clip. Where there is none, a frame is held: the drop preview shows that part in red.

## The four dissolves

Choose one under **Dissolve** in Properties:

**Crossfade** – the first clip fades out while the next one fades in, so for a moment you see both.

**Blur** – a crossfade in which the first clip blurs as it fades out and the next one arrives blurred and sharpens. Softer and dreamier.

**Add** – the next clip is added on top of the first, so the picture gets brighter in the middle. Good for light, flashes and night shots.

**Dark** – the next clip is multiplied over the first, so the picture gets darker in the middle before the next shot appears.

<figure class="docs-shot">

![The same cut from a harbour town to a dancer at its middle, four times: Crossfade, Blur, Add and Dark](assets/transitions/dissolve-kinds.webp)

<figcaption>The middle of the same cut as Crossfade, Blur, Add and Dark.</figcaption>
</figure>

## Options

**Effect** – switches to another kind of transition altogether, such as a wipe or a dip. Switching keeps the current duration.

**Duration** – how long the blend takes, from 0.1 to 5 seconds, in whole frames. Default 1 second. **Range** below it shows where the transition starts and ends and how many frames it has. Dragging an edge stops at the limit too, with a note. A transition saved longer than its limit by an earlier version keeps playing at that length; **Properties** says so, and the next change of length or kind sets it to the limit.

**Source Handles** – **Real** shows how much of the trimmed-off footage the transition uses, **Hold** how long a frame is held because there was not enough. **Audio** shows how long the sound fades, or **Cut (retimed clip)** and **Cut (no extra sound)** when it cannot fade.

**Include audio** (Crossfade) – also blends the clips' sound. Off at first. Between two clips on an audio track, the sound is always blended.

**Audio curve** (Crossfade, shown when the sound is blended) – **Auto** (the default) picks **Equal gain** for a cut inside one recording and **Equal power** for two different sounds. Choose one yourself if you prefer.

**Remove Transition** – takes it away again; the cut is hard again.

Double-click the transition to open it as a composition and change its layers: [Transition compositions](./Transition-Compositions.md).

## Titles and keyed clips

Titles, logos and keyed clips dissolve cleanly too: the old one fades away while the new one appears over whatever lies below.

![A title over a street dissolving into a keyed dancer at 0 %, 50 % and 100 %](assets/transitions/crossfade-title.webp)

## Limits

- The sound fades only where both clips have sound beyond the cut.
- Retimed or reversed clips cut their sound at the edit. Clips that play separated stems cut it in the preview only; the export blends them.
- Between two clips on an audio track, only Crossfade is offered.
- Where two partly see-through layers overlap during a dissolve, such as a title over a title, the colour comes out slightly too bright.

## Technical details

A dissolve is rendered as a small composition of the two clips with opacity keyframes, the same in the preview and the export. More: [Transition compositions](./Transition-Compositions.md) and [Transition compositions internals](./Transition-Compositions-Internals.md).
