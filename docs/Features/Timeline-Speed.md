[Back to Timeline](./Timeline.md)

# Freeze, loop and warp

Hold a frame, repeat a shot or bend its time. All of it is in the clip's right-click menu and in Properties under **Speed Change**.

<figure class="docs-shot">

![Five curves: Normal rises, Reverse falls, Freeze stays flat, Loop rises again and again, Warp goes up, down and up.](./assets/timeline/retime.svg)

<figcaption>A rising line plays forward, a falling line backward, a flat line holds.</figcaption>
</figure>

| I want to… | Use |
|---|---|
| play backward | **Reverse** |
| hold one frame | **Freeze frame at playhead** |
| repeat the shot | **Loop clip** |
| speed up, slow down and go back in one clip | **Warp clip** |
| simply play faster or slower | **Speed**, or [Rate Stretch](./Timeline-Tools.md#trim-change-where-a-clip-starts-or-ends) |

Freeze, Loop and Warp replace each other. The clip shows a badge with the active one, and its linked sound changes with it.

## Freeze

Put the playhead on the frame and choose **Freeze frame at playhead**. The whole clip now shows that frame, without sound. Effects and keyframes keep moving.

- Change the held frame with the source time in Properties.
- Drag the edge to hold it longer.
- **Unfreeze clip** brings the movement back. The clip keeps its length.

**Freeze only the end:** split the clip first, then freeze the second half.

## Loop

The trimmed part repeats. Drag the right edge as far as you like. **Phase** sets where in the shot it starts. Speed and Reverse still work.

## Warp

You say which moment of the shot shows when. Each point has two numbers: **Time** in the clip and **Source** in the shot.

1. Choose **Warp clip**. Nothing changes yet.
2. Put the playhead on a moment and choose **Add at playhead** under **Speed Change**.
3. Change its **Source**. A smaller number than the point before it plays backward.

<h3>Try it: back and forth</h3>

**Source** counts from the start of the file. On a 4-second clip that is not trimmed, set the points 0 → 0, 2 → 2 and 4 → 0. The dancer jumps, and jumps back.

## Limits

- Warp changes the pitch of the sound, even with Preserve Pitch on. Loop keeps the pitch at a steady speed.
- While Freeze or Warp is on, Speed and Reverse are kept but do nothing.
- A warp has 2 to 256 points.
- Dragging an edge stops at the next clip. **Ripple Trim** pushes it along.

## Technical details

[Retiming contracts](./Timeline-Retiming-Internals.md)
