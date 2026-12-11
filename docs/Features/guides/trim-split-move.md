# Trim, split and move clips

Shorten shots, cut them in two, move them around and take parts out, with the mouse or the keys.

Try it interactively: **Info → Tutorials → Workspace Tour**, its third part, Timeline Basics.

## 1. Trim an edge

<figure class="docs-shot docs-clip">
<video src="../assets/timeline/clips/trim-edges.mp4" poster="../assets/timeline/clips/trim-edges.webp" width="1280" height="182" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags the left edge of the clip on Video 1 to the right, then its right edge to the left; the clip gets shorter at both ends"></video>
<figcaption>1 — Left edge: where the shot starts. 2 — Right edge: where it ends.</figcaption>
</figure>

Drag the **Left edge** of a clip to where the shot gets interesting, the **Right edge** to where it should end. Its sound follows. A video stops at the end of its file; a picture or a title can be as long as you like.

## 2. Split at the playhead

<figure class="docs-shot docs-clip">
<video src="../assets/timeline/clips/split-at-playhead.mp4" poster="../assets/timeline/clips/split-at-playhead.webp" width="1280" height="182" autoplay muted loop playsinline preload="none" aria-label="Screen recording: the pointer drags the playhead in the ruler into the clip, Shift+C is pressed and the clip falls into two clips at the playhead"></video>
<figcaption>1 — Playhead: where the cut goes. 2 — Cut: two clips, picture and sound.</figcaption>
</figure>

Put the **Playhead** where you want to cut and press **Shift+C**. The selected clip becomes two at that **Cut**, picture and sound together. With nothing selected, or when the selected clip is not under the playhead, every clip under the playhead is cut.

To cut where you click instead, press **C** for the Blade, then click the clip. **Esc** goes back to selecting.

## 3. Move a clip

<figure class="docs-shot docs-clip">
<video src="../assets/timeline/clips/shift-snap-move.mp4" poster="../assets/timeline/clips/shift-snap-move.webp" width="1280" height="182" autoplay muted loop playsinline preload="none" aria-label="Screen recording: with snapping off, the pointer drags the second clip to the left with Shift held; it snaps to the end of the first clip"></video>
<figcaption>1 — Snapping: the magnet. 2 — Neighbour: the clip snaps to its edge.</figcaption>
</figure>

Drag the middle of a clip. Hold **Shift** while you drag, and it snaps to the edge of its **Neighbour**. The magnet button **Snapping** in the timeline toolbar keeps snapping on. Hold **Alt** while you drag to move the picture without its sound; **Alt** also turns snapping off.

## 4. Take a part out

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The right-click menu of the middle part of a split clip, from Copy down to Reverse: Split at Playhead (Shift+C), Ripple Delete and Delete Gap at Clip Start](../assets/timeline/clip-menu-ripple.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 617" aria-hidden="true" focusable="false">
<defs><marker id="clip-menu-ripple-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M388 309 L304 309" marker-end="url(#clip-menu-ripple-arrow)" />
<circle class="docs-shot-number" cx="388" cy="309" r="18" /><text x="388" y="309" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M587 432 L503 432" marker-end="url(#clip-menu-ripple-arrow)" />
<circle class="docs-shot-number" cx="587" cy="432" r="18" /><text x="587" y="432" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Ripple Delete: removes the clip and closes the gap. 2 — Delete Gap at Clip Start: closes the gap before it.</figcaption>
</figure>

Click the part you do not want and press **Delete**: it goes, and a gap stays. Right-click it and choose **Ripple Delete** instead, and the clips after it move left. To close a gap that is already there, right-click the clip after it and choose **Delete Gap at Clip Start**, or right-click the gap itself and choose **Erase Space Between Clips**.

## 5. Trim to the playhead

<figure class="docs-shot">

<div class="docs-shot-stage">

![The open Cut tool list at the left of the timeline ruler with the Blade tools, Trim Start to Playhead, Trim End to Playhead and their ripple versions; a selected clip with the playhead inside it](../assets/timeline/cut-tool-list.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 885" aria-hidden="true" focusable="false">
<defs><marker id="cut-tool-list-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M456 441 L372 441" marker-end="url(#cut-tool-list-arrow)" />
<circle class="docs-shot-number" cx="456" cy="441" r="18" /><text x="456" y="441" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M446 519 L362 519" marker-end="url(#cut-tool-list-arrow)" />
<circle class="docs-shot-number" cx="446" cy="519" r="18" /><text x="446" y="519" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Trim Start to Playhead: cuts off everything before. 2 — Trim End to Playhead: cuts off everything after.</figcaption>
</figure>

Select a clip and put the playhead inside it. Hold the Cut button beside the ruler and choose **Trim Start to Playhead** or **Trim End to Playhead**. The ripple versions close the gap as well. These have no key at first; give them one under **Edit → Settings... → Shortcuts**.

Made a mistake? **Ctrl+Z**; **Ctrl+Shift+Z** brings it back.

## I want to…

| I want to… | Do this |
|---|---|
| shorten a clip and close the gap | the **Ripple Trim** tool: [Timeline tools](../Timeline-Tools.md#trim-change-where-a-clip-starts-or-ends) |
| move the cut between two clips | the **Rolling Edit** tool |
| show another moment of the shot | the **Slip** tool |
| move several clips | drag a frame around them, then drag one |
| cut every track at once | **Split All Tracks at Playhead** in the Cut list |
| trim only the sound | **Shift**-click it first, then drag its edge |

**Go deeper:** [Select, move and copy clips](../Timeline-Editing.md) · [Timeline tools](../Timeline-Tools.md) · [Keyboard shortcuts](../Keyboard-Shortcuts.md)
