# Animate with keyframes

You let a picture fade in and slide into place, then make the movement soft.

## 1. Set the first key

Select a clip on the timeline and open **Properties** → **Transform**. Put the playhead at the start of the clip.

Drag **Opacity** to 0 %, then click the **diamond** next to it. Its tooltip says **Add keyframe**. The diamond turns white: Opacity now has a key.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Transform tab with Opacity at 0 % and its white diamond, the playhead at the start of the clip and the Preview black](../assets/keyframes/keys-opacity-first.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 566" aria-hidden="true" focusable="false">
<defs><marker id="keys-opacity-first-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M641 354 L725 354" marker-end="url(#keys-opacity-first-arrow)" />
<circle class="docs-shot-number" cx="641" cy="354" r="18" /><text x="641" y="354" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M982 453 L982 369" marker-end="url(#keys-opacity-first-arrow)" />
<circle class="docs-shot-number" cx="982" cy="453" r="18" /><text x="982" y="453" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Opacity at 0 %. 2 — The diamond: white once the value has keys.</figcaption>
</figure>

## 2. Set the second key

Move the playhead one second further and drag **Opacity** to 100 %. A second key appears by itself: once a value has keys, every change at a new time sets one.

Press **Space**. The picture fades in.

<figure class="docs-shot docs-clip">
<video src="../assets/keyframes/clips/keys-fade-in.mp4" poster="../assets/keyframes/clips/keys-fade-in.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The dancer picture fades in from black over one second while the small Opacity value at the bottom left counts from 0 to 100 %"></video>
<figcaption>Two keys on Opacity: the picture fades in.</figcaption>
</figure>

## 3. Let it slide in

Go back to the start of the clip. Click the X value of **Position** and type a value that puts the picture outside the frame on the left, for a 1920 px wide film about `-1920`. X counts pixels from the centre. Click the **diamond** next to **Position**; its tooltip says **Add position keyframes**, and it keys X and Y together. Move the playhead to one second and set X back to `0`.

<figure class="docs-shot docs-clip">
<video src="../assets/keyframes/clips/keys-slide-in.mp4" poster="../assets/keyframes/clips/keys-slide-in.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="The dancer picture slides in from the left at an even pace while it fades in, and stops hard in the middle"></video>
<figcaption>Position keys: the picture slides in, at an even pace.</figcaption>
</figure>

## 4. Find the keys on the timeline

Click the arrow left of the track name. The track opens and shows one row per animated value, such as **Opacity**, **Pos X** and **Pos Y**, with its keys. Rows show for the selected clip. Drag a key left or right to change its timing.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The expanded track Video 1 with the rows Opacity, Pos X and Pos Y and two keys in each, the second Pos X key selected](../assets/keyframes/keys-track-rows.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 241" aria-hidden="true" focusable="false">
<defs><marker id="keys-track-rows-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M416 46 L416 130" marker-end="url(#keys-track-rows-arrow)" />
<circle class="docs-shot-number" cx="416" cy="46" r="18" /><text x="416" y="46" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M511 158 L427 158" marker-end="url(#keys-track-rows-arrow)" />
<circle class="docs-shot-number" cx="511" cy="158" r="18" /><text x="511" y="158" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — The Opacity row with its two keys. 2 — The Pos X row.</figcaption>
</figure>

## 5. Make it soft

Right-click the first key in the **Pos X** row and choose **Ease Out**. The picture now slows down before it stops, instead of halting hard.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The right-click menu of the first Pos X key: Linear, Ease In, Ease Out and Ease In-Out, then the Motion Curves and Delete Keyframe, the pointer on Ease Out](../assets/keyframes/keys-ease-menu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 1524" aria-hidden="true" focusable="false">
<defs><marker id="keys-ease-menu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M154 337 L238 337" marker-end="url(#keys-ease-menu-arrow)" />
<circle class="docs-shot-number" cx="154" cy="337" r="18" /><text x="154" y="337" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Ease Out: the value arrives slowly.</figcaption>
</figure>

## 6. Shape the curve

Press **G** for **Graph** mode. Click **Position X** in the list on the left, select a key and drag its handles to bend the curve. Press **G** again to go back.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The timeline in Graph mode with the Position X curve active and the selected second key with its cyan handle](../assets/keyframes/keys-graph.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 411" aria-hidden="true" focusable="false">
<defs><marker id="keys-graph-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M856 41 L940 41" marker-end="url(#keys-graph-arrow)" />
<circle class="docs-shot-number" cx="856" cy="41" r="18" /><text x="856" y="41" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M155 220 L71 220" marker-end="url(#keys-graph-arrow)" />
<circle class="docs-shot-number" cx="155" cy="220" r="18" /><text x="155" y="220" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Graph mode. 2 — The active curve; drag the handles of a selected key to bend it.</figcaption>
</figure>

## Change it

| I want to… | Do this |
|---|---|
| move the fade later | select both keys in the **Opacity** row (**Shift**+click) and drag them |
| remove all keys of a value | right-click its **diamond** |
| copy a key to another moment | select it, **Ctrl+C**, move the playhead, **Ctrl+V** |
| start and stop softly | right-click the key and choose **Ease In-Out** |
| undo a step | **Ctrl+Z** |

**Go deeper:** [Keyframes](../Keyframes.md) · [Curves and easing](../Keyframes-Curves.md) · [Keyframe nodes](../Node-Keyframes.md)
