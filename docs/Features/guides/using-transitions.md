# Using transitions

Put a transition on a cut, change its kind and length, and take it away again. It takes about three minutes.

You need two clips next to each other on one track.

## 1. Open the Transitions panel

Click the **+** at the end of a panel's tab bar and choose **Editing → Transitions**. The panel shows one card per family, such as **Dissolve**, **Wipe** or **Zoom**; the number on a card says how many kinds it holds.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Transitions panel: the length field empty (Auto), the 2D family cards with the number of their kinds, the Dissolve card opened into Crossfade, Blur Dissolve, Additive Dissolve and Non-Additive Dissolve](../assets/transitions/transitions-panel.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 1175" aria-hidden="true" focusable="false">
<defs><marker id="transitions-panel-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M35 184 L119 184" marker-end="url(#transitions-panel-arrow)" />
<circle class="docs-shot-number" cx="35" cy="184" r="18" /><text x="35" y="184" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M35 557 L119 557" marker-end="url(#transitions-panel-arrow)" />
<circle class="docs-shot-number" cx="35" cy="557" r="18" /><text x="35" y="557" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M403 29 L487 29" marker-end="url(#transitions-panel-arrow)" />
<circle class="docs-shot-number" cx="403" cy="29" r="18" /><text x="403" y="29" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Dissolve, clicked open to show its kinds. 2 — Wipe; the number on a card counts its kinds. 3 — The length field: empty means Auto.</figcaption>
</figure>

## 2. Drop it on the cut

Drag a card onto the place where the two clips meet. The card drops the family's usual kind, for Dissolve a Crossfade. Click a card first to see its kinds, and drag one of them instead.

The field at the top of the panel sets the length of every transition you drop. Leave it empty (**Auto**), and each one comes with its own length.

<figure class="docs-shot docs-clip">
<video src="../assets/transitions/transition-drop.mp4" poster="../assets/transitions/transition-drop.webp" width="1280" height="656" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags the Dissolve card from the Transitions panel onto the cut between the harbour and the dancer clip; while it hovers, the drop preview shows the transition with a red part on the side of the dancer clip, which starts at its first frame; it drops a Crossfade"></video>
<figcaption>Drop on the cut. Red marks a held frame.</figcaption>
</figure>

**You see red in the drop preview?** One clip has no footage beyond the cut, so a frame is held there. Trim that clip a little shorter to give the transition real footage.

## 3. Change the length

Drag an edge of the transition in the timeline, or drag its middle to move it along the cut. For exact numbers, click it and set **Duration** in **Properties**.

<figure class="docs-shot docs-clip">
<video src="../assets/transitions/transition-resize.mp4" poster="../assets/transitions/transition-resize.webp" width="1280" height="216" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags the right edge of a Crossfade on the timeline to make it longer, then drags its middle a little to the left"></video>
<figcaption>Drag an edge for the length, the middle to move it.</figcaption>
</figure>

## 4. Change its kind

Click the transition. **Properties** shows its family as a row of buttons: click another one, for example **Blur** instead of **Crossfade**. **Effect** at the top switches to a different family altogether, such as from **Dissolve** to **Wipe**.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![Properties of a selected Crossfade: the Effect list at the top, the Dissolve buttons with Crossfade active, then Timing with Duration](../assets/transitions/transition-properties.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 945" aria-hidden="true" focusable="false">
<defs><marker id="transition-properties-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 169 L106 169" marker-end="url(#transition-properties-arrow)" />
<circle class="docs-shot-number" cx="22" cy="169" r="18" /><text x="22" y="169" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M28 571 L112 571" marker-end="url(#transition-properties-arrow)" />
<circle class="docs-shot-number" cx="28" cy="571" r="18" /><text x="28" y="571" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M28 424 L112 424" marker-end="url(#transition-properties-arrow)" />
<circle class="docs-shot-number" cx="28" cy="424" r="18" /><text x="28" y="424" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Effect: another family. 2 — The kinds of this family. 3 — The kind in use.</figcaption>
</figure>

## 5. Make it your own

**Double-click** the transition. It opens as a small composition with both clips and the transition's keyframes and effects; change anything there. See [Transition compositions](../Transition-Compositions.md).

<figure class="docs-shot">

![The opened Blur Dissolve composition in its own timeline tab beside Main Comp: the incoming clip above the outgoing clip on two tracks, each with its opacity keyframe line across the 1.5-second transition](../assets/transitions/transition-composition.webp)

<figcaption>The transition as a composition: both clips and its own keyframes.</figcaption>
</figure>

## 6. Take it away

Click the transition and choose **Remove Transition** at the bottom of **Properties**. The cut is hard again. **Ctrl+Z** brings it back.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The bottom of Properties for a selected Crossfade with the Remove Transition button](../assets/transitions/transition-remove.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 997" aria-hidden="true" focusable="false">
<defs><marker id="transition-remove-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M22 974 L106 974" marker-end="url(#transition-remove-arrow)" />
<circle class="docs-shot-number" cx="22" cy="974" r="18" /><text x="22" y="974" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Remove Transition makes the cut hard again.</figcaption>
</figure>

## Done

Press **Space** and watch the cut.

| I want to… | Do this |
|---|---|
| the same length for many transitions | type it in the panel's length field before dropping |
| the sound to fade too | tick **Include audio** on a Crossfade |
| a fade through black | drop a [Dip](../Transitions-Dip.md) transition |
| a transition on the phone | tap the square on the cut: [Phone editor](../Phone-Editor.md) |

Go deeper: [Dissolve](../Transitions-Dissolve.md) · [Wipe](../Transitions-Wipe.md) · [Push](../Transitions-Push.md) · [Slide](../Transitions-Slide.md) · [Dip](../Transitions-Dip.md) · [Iris](../Transitions-Iris.md) · [Light](../Transitions-Light.md) · [Zoom](../Transitions-Zoom.md) · [Compositions and transitions](../Timeline-Compositions.md) · [Transition compositions](../Transition-Compositions.md)
