# Track a person or object

Click a person or object in the Preview, and the editor draws an outline around it and follows it through the shot. The result becomes an animated mask. First steps: [Surface Tracking](./Surface-Tracking.md).

The outline is a rough frame around the object, not an exact cut-out. For a cut-out along the edge of a person, use [Roto and segmentation](./Roto-And-Segmentation.md).

## Try it

1. Select a video clip and open **Properties** → **Tracking**.
2. Click **+ Object**, then click the person in the Preview. The first time, the selection model is downloaded; after that it runs in your browser.
3. Click more parts to include them; **Ctrl**-click (**Cmd** on a Mac) a part to leave it out.
4. Click **Track →**, then **← Track**. The outline follows the person in both directions.
5. Open **Use track** and click **Create animated mask**.

The new mask sits in the clip's **Masks** tab ([Mask settings](./Masks-Settings.md)). It is set to **Effect input only**, so the clip stays whole and effects such as [Slit Scan](./effects/slit-scan.md) can use the mask.

## Options

### Selection

<figure class="docs-shot">

<div class="docs-shot-stage">

![The dancer in the Preview with a six-point outline around her and a green include point, and the Tracking tab with the Selection section: + Include, − Exclude, Points and Padding.](./assets/tracking/object-selection.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 717" aria-hidden="true" focusable="false">
<defs><marker id="object-selection-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M663 365 L747 365" marker-end="url(#object-selection-arrow)" />
<circle class="docs-shot-number" cx="663" cy="365" r="18" /><text x="663" y="365" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M955 365 L871 365" marker-end="url(#object-selection-arrow)" />
<circle class="docs-shot-number" cx="955" cy="365" r="18" /><text x="955" y="365" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M687 430 L771 430" marker-end="url(#object-selection-arrow)" />
<circle class="docs-shot-number" cx="687" cy="430" r="18" /><text x="687" y="430" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M612 454 L762 454" marker-end="url(#object-selection-arrow)" />
<circle class="docs-shot-number" cx="612" cy="454" r="18" /><text x="612" y="454" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — + Include. 2 — − Exclude. 3 — Points of the outline. 4 — Padding around the object.</figcaption>
</figure>

**+ Include** and **− Exclude** – what a click in the Preview does: add a region to the object or leave it out. **Ctrl**/**Cmd**-click always leaves out. You can click again while the editor is still thinking; it uses your latest clicks. With the keyboard, the arrow keys move a dashed cursor in the Preview (**Shift** moves further), and **Enter** or **Space** clicks there.

**Refine** – brings you back to clicking after **Edit outline** or **Exclude area**, to correct the selection on the current frame.

**Undo click** – takes back your last click; greyed while there is only one. **Reset** removes all clicks.

**Points** – how many corners the outline has. Few points make a smooth, loose frame; more follow the shape more closely but can jitter. 4 to 32 on the slider, 3 to 64 typed in, default 6.

**Padding** – how much room the outline leaves around the object, so arms and edges stay inside. 0 % to 50 %, default 10 %.

A change of **Points** or **Padding** is a draft for the current frame. **Apply correction** or the next tracking pass keeps it; moving the playhead before that drops it.

**Render outline** – draws the outline into the picture, in the preview and the export. Off by default.

### Track

**Edit outline** – lets you drag the outline's points in the Preview. Click on an edge to add a point there, **Alt**-click or **Delete** removes one. With the keyboard, the arrow keys move a focused point (**Shift** moves further) and **Enter** on an edge adds a point.

**Apply correction** – saves your changed outline for this frame. Do this before you move the playhead.

**Exclude area** – four corners in the Preview, saved with **Apply correction**. On an object track it only hides the drawn outline in that area, from this frame on; the tracker and the animated mask do not use it.

**Start** and **End** – the part to track, in seconds of the original video, between the clip's In and Out points. The playhead must lie inside.

**← Track** and **Track →** – track backwards or forwards from the playhead. The Preview shows each frame as it is worked on; **Cancel** stops and keeps the previous result. When the object is lost, the playhead stays on the last good frame and a message says why.

The coverage bar under the name shows which part of the clip has tracking. Gaps have none.

### Use track

**Create animated mask** – makes an editable mask that follows the outline, with one key per frame of the composition. Where the track has a gap, the mask is empty. Clips longer than 18,000 frames must be trimmed first.

**Attach element** – lets another clip follow the object ([Link a clip to a track](./Surface-Tracking-Surfaces.md#link-a-clip-to-a-track)).

## Correct a track

Every frame on which you clicked or applied a correction is a fixed point. Between fixed points, the tracker blends your corrections into the frames it tracked, and a new tracking pass keeps them. So:

1. Go to a frame where the outline slips.
2. Click **Refine** and add a point, or **Edit outline** and **Apply correction**.
3. Track again over a short range around it.

## Limits

- Blur, covering objects, a moving background with strong texture and big turns of the body can make the outline drift or stop. Add fixed points and track short ranges.
- The outline cannot recover frames where the object was never visible.
- One tracking pass covers at most 1,800 frames; continue from its last frame for longer shots.

## Technical details

The selection uses SlimSAM in a browser worker, the tracking OpenCV feature flow. More: [Surface Tracking internals](./Surface-Tracking-Internals.md).
