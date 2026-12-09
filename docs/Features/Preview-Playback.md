[Back to Preview](./Preview.md)

# Play, scrub and step

<figure class="docs-shot docs-shot--detail">

![The playback buttons below the preview: In flag, previous edit, previous frame, stop, play, next frame, next edit, Out flag, loop, and the time 00:00:01:18](./assets/preview/transport.webp)

<figcaption>① Set the start of a range. ② One frame back; the arrows beside jump to the previous or next cut. ③ Play. ④ Set the end of the range. ⑤ Play again and again. ⑥ The clock.</figcaption>
</figure>

## Keys

| Key | Does |
|---|---|
| **Space** | play and stop |
| **J** / **K** / **L** | backwards / stop / forwards |
| **Left** / **Right** | one frame back / forward |
| **I** / **O** | set the start and the end of a range |
| **Shift+L** | play the range again and again |

A frame step always lands exactly on the next frame, at 24, 25, 30 or 60 frames per second. Stepping while the film plays stops it first.

## Play only a part

Press **I** at the start and **O** at the end. Play now runs inside that range. Click a lit In or Out flag below the picture to remove it again.

With In and Out set, the clock shows the time inside the range.

## The clock

Double-click the time to switch between time and frames. In the [smaller timeline toolbar](./Timeline-Navigation.md#a-smaller-toolbar) you can click the length to change it: **Enter** keeps it, **Escape** cancels.

## Smooth playback

| If… | Do this |
|---|---|
| 4K or many layers stutter | click **Full** at the bottom left of the picture and choose **Half** or **Quarter** |
| a big camera file stutters | make a [proxy](./Proxy-System.md) |
| a part with heavy effects stutters | render it to memory: [RAM preview](#ram-preview) |
| scrubbing back and forth is slow | give it more memory: **Settings → General → Performance → Timeline RAM cache** |

**Half** and **Quarter** only change the preview. Your export keeps its full size.

### RAM preview

The preview renders the part around the playhead into memory and then plays it from there. The rendered part is green on the timeline ruler. Frames that are only in the scrub memory are yellow.

## Let it run on its own

A noise background or a signal effect can keep moving while the timeline stands still. Switch **Lock** to **Free** at the top of the Transform tab of a clip.

| What | Where |
|---|---|
| a video clip or a composition clip | Transform tab, **Lock / Free** |
| a group of tracks | the repeat button in the group header, or **Free Run** in its menu: [Track groups](./Track-Groups.md#free-run) |

A free clip loops between its In and Out. It starts when it comes into the picture. The export ignores it and follows the timeline, so every export looks the same.

## Technical details

[Exact frames: inside](./Preview-Frame-Internals.md) · [Render loop](./Preview-Internals.md#render-loop)
