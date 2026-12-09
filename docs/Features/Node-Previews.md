[Back to Nodes](./Node-Workspace.md)

# Previews on the cards

Each card shows what leaves it: a picture, a number, a curve or a shape. Follow them from left to right and you see where a look is made, or where it breaks.

<figure class="docs-shot docs-shot--detail">

![Cards inside Kaleidoscope with their previews: the source picture, a red and green position map, and the finished pattern.](./assets/nodes/previews-inside.webp)

<figcaption>1 — Picture: the frame that comes in. 2 — Map: positions shown as colours, red grows to the right, green downwards. 3 — Result: the finished pattern.</figcaption>
</figure>

## Options

**Previews** in the toolbar switches all card pictures on or off. They are on by default.

The small **viewer button** on a card switches only that card. With everything off, you can still switch on single cards. The choice is saved with the clip.

The **output list** on a card with several outputs picks which one it shows.

**Signals** in the toolbar shows or hides the dots that travel along the cables during playback. They show the direction and follow the speed of playback or scrubbing. They do not show how hard a node works. When you scrub, the dots always show.

## What you can see

| Card | Shows |
|---|---|
| Source | the clip's own picture, before effects |
| Effects, masks, color steps, Target | the real picture at that point |
| Math and controls | the current number |
| Keyframes | the curve and where you are in it |
| 3D models | the rendered scene |
| Tracking, depth and geometry | saved data, shapes as wireframes |
| Flock | numbers, or a sample of the particles |

In a graph that works on every pixel, a number card can also show a picture: bright where the value is high. In Voxel Relief, a number stands for the cell in the middle of the picture.

## Good to know

- A dash or a short message means there is nothing to show yet, for example because a file is still loading or missing. Opening a preview never starts an analysis or a bake.
- While playing, the cards update less often so that the video stays smooth. The small pictures never change the quality of the preview or the export.
- A very small card keeps its last picture. Zoom in and it updates.

## Limits

- Cameras, lights, nulls, effectors, MIDI clips and scores have no picture, and their card says so.
- A still image shows even when the playhead is elsewhere. Cards that need rendering then say **Playhead is outside this clip**.
- Particle samples of a Flock can be old; the card then marks them as stale. All branches of a Flock scene show the same rendered scene.
- The key inputs and outputs of Color nodes show no picture.
- The raw depth from which Face Cables were baked is not kept, so its card stays empty.

## Technical details

[How the node canvas draws](./Node-Preview-Internals.md)
