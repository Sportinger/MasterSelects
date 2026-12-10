# Track a person or object

Click a person or object in the Preview, and the editor draws an outline around it and follows it through the shot. The result becomes an animated mask. First steps: [Surface Tracking](./Surface-Tracking.md).

The outline is a rough frame around the object, not an exact cut-out. For a cut-out along the edge of a person, use [Roto and segmentation](./Roto-And-Segmentation.md).

## Try it

1. Select a video clip and open **Properties → Tracking**.
2. Click **+ Object**, then click the person in the Preview. The first time, the selection model is downloaded; after that it runs in your browser.
3. Click more parts to include them; **Ctrl**-click (**Cmd** on a Mac) a part to leave it out.
4. Click **Track →**, then **← Track**. The outline follows the person in both directions.
5. Open **Use track** and click **Create animated mask**.

The new mask sits in the clip's **Masks** tab ([Mask settings](./Masks-Settings.md)). It is set to **Effect input only**, so the clip stays whole and effects such as [Slit Scan](./effects/slit-scan.md) can use the mask.

## Options

### Selection

<!-- picture pending: kind=editor-shot; shows=a dancer in the Preview with a six-point outline around her and a green include point, and the Tracking tab with the Selection section; callouts=1 + Include, 2 − Exclude, 3 Points, 4 Padding; state=dancer_stage_motion.mp4 selected, Properties → Tracking → Object & surface, one object track, one include click on the dancer, outline at 6 points and 10 % padding; caption=1 — + Include. 2 — − Exclude. 3 — Points of the outline. 4 — Padding around the object. -->

**+ Include** and **− Exclude** – what a click in the Preview does: add a region to the object or leave it out. **Ctrl**/**Cmd**-click always leaves out. You can click again while the editor is still thinking; it uses your latest clicks.

**Refine** – turns clicking in the Preview back on, to correct the selection on the current frame.

**Undo click** – takes back your last click. **Reset** removes all clicks.

**Points** – how many corners the outline has. Few points make a smooth, loose frame; more follow the shape more closely but can jitter. 4 to 32 on the slider, up to 64 typed in, default 6.

**Padding** – how much room the outline leaves around the object, so arms and edges stay inside. 0 % to 50 %, default 10 %.

**Render outline** – draws the outline into the picture, in the preview and the export. Off by default.

### Track

**Edit outline** – lets you drag the outline's points in the Preview. Click on an edge to add a point there, **Alt**-click or **Delete** removes one. With the keyboard, the arrow keys move a focused point (**Shift** moves further) and **Enter** on an edge adds a point.

**Apply correction** – saves your changed outline for this frame. Do this before you move the playhead.

**Exclude area** – four corners in the Preview around something that covers the object for a while, such as a passing arm. The tracker ignores that area.

**Start** and **End** – the part of the clip to track, in seconds of the clip. The playhead must lie inside.

**← Track** and **Track →** – track backwards or forwards from the playhead. The Preview shows each frame as it is worked on; **Cancel** stops and keeps the previous result. When the object is lost, the playhead stays on the last good frame and a message says why.

The coverage bar under the name shows which part of the clip has tracking. Gaps have none.

### Use track

**Create animated mask** – makes an editable mask that follows the outline, with one key per frame. Where the track has a gap, the mask is empty.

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
