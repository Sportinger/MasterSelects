[Back to Timeline](./Timeline.md)

# Clip types

What you can put on a track, and what is special about each kind.

| Clip | Where it comes from | How long |
|---|---|---|
| **Video**, **audio** | Media panel, or a file dropped on a track | as long as the file |
| **Image** | Media panel, or a file dropped on a track | as long as you like |
| **Text**, **solid**, **motion shape** | **Add Layer** | as long as you like |
| **3D shape**, **camera**, **light** | **Add Layer** | as long as you like |
| **Lottie**, **Rive** | Media panel | longer with Loop on |
| **Composition** | Media panel | see [Compositions](./Timeline-Compositions.md) |

**Add Layer:** right-click an empty spot on a video track. The list also has an **Adjustment Layer**, which changes everything below it, and **Flock** swarms.

## Video and images

Drop a video on a video track and its sound lands on an audio track. Drop it on an audio track, and the sound goes exactly there and the picture to the lowest free video track.

New clips keep their own size. When a video or picture you drop on a track has another size than the composition, the editor asks: **Fit**, **Stretch** or **Keep**. Resize them later in Properties.

**View → Thumbnails** hides the small pictures on the clips.

## Text

Type, outline, shadow and text on a path: see [Text clips](./Text-Clips.md).

## Solid

One flat colour, for backgrounds and mattes. A **Blank Clip** is a see-through solid: an empty canvas for effects that draw something, such as [Stick Figure](./effects/stick-figure.md).

<h3 id="solid-size">Solid size</h3>

A solid is as big as its composition. Choose another **Size** in Properties (PAL, NTSC, HD or Custom), and effects work on exactly those pixels.

**Example: an old TV in a 4K picture.** Make a PAL solid, put an analog effect on it and scale it onto the screen of the TV. The noise keeps its real PAL grain, and it costs far less than a full 4K layer.

- At 100 % scale, one solid pixel covers one pixel of the composition.
- Position counts in pixels from the centre: right and down are positive.
- Masks move, scale and turn with the solid.

The exact placement formulas are in [Placing a sized solid](./Timeline-Edit-Internals.md#placing-a-sized-solid-in-a-larger-composition).

## Motion shapes

Rectangle, ellipse, polygon, star and path, with fill, outline and repeats. **Convert Solid to Motion Shape** in the clip menu keeps effects and keyframes. More: [Shapes and replicators](./Motion-Design.md).

## Lottie and Rive

Set loop, playback and fit in Properties. Switches and numbers inside the animation can have keyframes. More: [Vector animation](./Vector-Animation.md).

## 3D, cameras and effectors

Cube, sphere, plane, cylinder, torus and cone, with the same transform and keyframes as other clips. More: [3D layers](./3D-Layers.md).

## Downloads

When the [AI chat](./AI-Integration.md) downloads a video for you (this needs the [Native Helper](./Native-Helper.md)), the running download already has its place on the timeline and turns into a clip when it is done.

## Technical details

[Clip internals](./Timeline-Edit-Internals.md) · [How the timeline draws](./Timeline-Internals.md)
