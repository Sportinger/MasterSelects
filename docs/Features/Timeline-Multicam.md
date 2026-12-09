[Back to Timeline](./Timeline.md)

# Multicam

You filmed a show with several cameras. Line them up by their sound, then cut live with the number keys.

<figure class="docs-shot">

![Three camera tracks with one clip at a time, and one sound track that runs through.](./assets/timeline/multicam.svg)

<figcaption>At every moment, one camera is on air.</figcaption>
</figure>

## 1. Sync

1. Put each camera on its own video track. The top track is camera 1.
2. Click the first clip, **Shift**+click the others, and choose **Sync via Audio** in the right-click menu.

The clips line up and stay linked. Long recordings work too.

## 2. Cut

1. Open the **Multi Preview**: click **+** in a tab bar, then **Editing**. Switch on **Multicam** there.
2. Press play and cut with **1** to **4**.

The first time, the top camera stays in the picture wherever it has film, and the other tracks are cleared there. Nothing is lost: a key brings the other camera back at the right moment.

| When | A number key… |
|---|---|
| playing | cuts at the playhead; the camera stays until the next cut |
| paused | swaps the whole shot under the playhead |

## 3. Adjust

- **Move a cut:** drag the edge of a shot. The neighbour follows, so there is no hole.
- **Undo:** every switch is one step.
- **Grade and trim** as usual: the pieces are normal clips.
- Switch **Multicam** off and the number keys do their usual job. Your cut stays.

## Limits

- Cameras must run at normal speed, not reversed.
- A camera only fills the part it has film for.

## Technical details

[Multicam internals](./Timeline-Edit-Internals.md#multicam) · [Sound sync](./Audio-Processing-Internals.md#multicam-and-analysis)
