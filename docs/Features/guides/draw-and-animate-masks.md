# Draw and animate masks

You cut a performer out of a shot with a soft oval and let the oval follow them across the stage.

## 1. Open the Masks tab

Put the shot on a track above a dark clip or a background, so you see what the mask cuts away. Select the shot and open **Properties** → **Masks**.

<!-- picture pending: kind=editor-shot; shows=the empty Masks tab with its toolbar, the dancer shot in the Preview; callouts=1 Masks; state=dancer_stage_motion.mp4 on V2 above a dark blue solid on V1, the dancer clip selected, Properties → Masks open, no mask yet; caption=1 — Masks: the tab with the mask tools. -->

## 2. Draw an oval

Click **Draw Ellipse**, or press **E**, and drag an oval around the performer in the Preview. Outside the oval the clip is now see-through.

<!-- picture pending: kind=doc-clip-operation; shows=dragging an ellipse around the dancer in the Preview; the background shows outside it as soon as the mouse is released; callouts=; state=same project, Masks tab open, Draw Ellipse active; caption=Drag an oval around the performer. -->

## 3. Soften the edge

In the **Edge** group, drag **Feather** to about 60 px. A red band in the Preview shows where the soft edge runs, and fades out shortly after you stop.

<!-- picture pending: kind=editor-shot; shows=the dancer inside a soft ellipse, the red feather guide band around the outline, and the Edge group with Feather at 60 px; callouts=1 Feather; state=same project, one Ellipse Mask, Feather being dragged to 60 px; caption=1 — Feather: how soft the edge is. -->

## 4. Pin the shape

Put the playhead where the performer starts to move and click the **Mask Path** diamond. The shape now has a key.

<!-- picture pending: kind=editor-shot; shows=the Edge group with the Mask Path diamond filled after the click; callouts=1 Mask Path; state=same project, playhead at 2 s, one Mask Path key; caption=1 — Mask Path: the diamond pins the whole shape at the playhead. -->

## 5. Follow the performer

Move the playhead a second or two further. Drag inside the oval in the Preview to move it back onto the performer. A new key is set by itself. Repeat until the end of the movement, then press **Space**.

<!-- picture pending: kind=doc-clip-loop; shows=the soft oval following the dancer across the stage, with the mask outline visible; callouts=; state=same project, Mask Path keys every 2 s along the dancer's way, Feather 60 px; caption=Mask Path keys: the oval follows the performer. -->

Each time you drag points, edges or the whole mask, a key is set at the playhead. Feather has its own diamond and is not part of these keys. Change the shape too, if the performer turns or comes closer.

## Change it

| I want to… | Do this |
|---|---|
| keep everything except the oval | click **Invert** (**Alt+I**) |
| draw a free outline | **Pen Tool** (**P**): click points, click the first point to close |
| make one side hard and one side soft | click an edge in the Preview and set **Edge Feather** |
| cut a hole into another mask | add a second mask and choose **Subtract** |
| remove all keys of the shape | right-click the **Mask Path** diamond |
| let the editor follow the performer | [Track a person or object](../Surface-Tracking-Objects.md) and create an animated mask; set its **Mask usage** to **Composite + effect input** to cut the clip |

**Go deeper:** [Masks](../Masks.md) · [Draw and edit masks](../Masks-Drawing.md) · [Mask settings](../Masks-Settings.md) · [Keyframes](../Keyframes.md)
