# Masks

A mask cuts a clip down to a shape you draw: a rectangle, an ellipse or a free outline. Outside the shape the clip is see-through, so the tracks below show.

Use masks to show only part of a shot, to frame a performer in a soft oval, to cut a window into a picture or to hide something at the edge of the frame. A mask moves, scales and turns with its clip, in 2D and in 3D.

## Try it: a soft oval

<!-- picture pending: kind=editor-shot; shows=a dancer clip cut to a soft ellipse in the Preview, the blue mask outline with its points, and the Masks tab with the toolbar and the active mask card; callouts=1 Masks, 2 Draw Ellipse, 3 Feather, 4 Invert; state=a dancer clip on a track above a dark background clip, Properties → Masks open, one Ellipse Mask around the dancer with Feather 60 px, the mask selected; caption=1 — Masks. 2 — Draw Ellipse. 3 — Feather: a soft edge. 4 — Invert. -->

1. Select a video clip on the timeline.
2. Open the **Masks** tab in **Properties**.
3. Click **Draw Ellipse** (or press **E**), then drag an ellipse over the performer in the Preview.
4. Raise **Feather** to about 60 px. The edge gets soft.
5. Click **Invert** (**Alt+I**): now the oval is cut out and the rest stays.

The mask outline shows only while the Masks tab is open.

**Tip:** to animate a mask, click the **Mask Path** diamond, move the playhead and change the shape. Every change of the shape becomes a key.

## What you can do

| I want to… | Go to |
|---|---|
| draw a shape or a free outline | [Draw and edit masks](./Masks-Drawing.md) |
| move points, edges and curves | [Edit in the Preview](./Masks-Drawing.md#edit-in-the-preview) |
| soften the edge | [Feather](./Masks-Settings.md#edge) |
| combine several shapes | [Add, Subtract, Intersect](./Masks-Settings.md#mask) |
| animate the shape | [Animate a mask](./Masks-Settings.md#animate-a-mask) |
| cut out a moving person automatically | [Roto and segmentation](./Roto-And-Segmentation.md) |
| follow an object with a mask | [Track a person or object](./Surface-Tracking-Objects.md) |
| crop the clip at its edges | **Cropping** in the Transform tab ([The Properties panel](./Properties-Panel.md)) |

## Find your way

- [Draw and edit masks](./Masks-Drawing.md): the tools, points, curves, edges and keys.
- [Mask settings](./Masks-Settings.md): every control in the Masks tab, and animation.

**For developers:** [Masks internals](./Masks-Internals.md)
