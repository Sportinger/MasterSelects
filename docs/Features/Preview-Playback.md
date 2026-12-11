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

A frame step always lands exactly on the next frame, at 24, 25, 30 or 60 frames per second. The arrow keys do not stop playback: pause first to step frame by frame.

## Play only a part

Press **I** at the start and **O** at the end. Play now runs inside that range. Click a lit In or Out flag below the picture to remove it again.

With the [smaller timeline toolbar](./Timeline-Navigation.md#a-smaller-toolbar) on and In and Out set, the clock shows the time inside the range and the length of the range in place of the film's length.

## The clock

With the [smaller timeline toolbar](./Timeline-Navigation.md#a-smaller-toolbar) on, double-click the time to switch between time and frames, and click the length to change it: **Enter** keeps it, **Escape** cancels.

## Smooth playback

| If… | Do this |
|---|---|
| 4K or many layers stutter | click **Full** just below the picture, at the left, and choose **Half** or **Quarter** |
| a big camera file stutters | make a [proxy](./Proxy-System.md) |
| scrubbing back and forth is slow | give it more memory: **Edit → Settings... → General → Performance → Timeline RAM cache** |

**Half** and **Quarter** only change the preview. Your export keeps its full size.

### RAM preview

Rendering a part into memory for smooth playback is built, but not switched on yet on masterselects.com. Frames that are in the scrub memory are yellow on the timeline ruler.

## Let it run on its own

A noise background or a signal effect can keep moving while the timeline stands still. Put it in a composition, select the composition clip, and switch **Lock** to **Free** at the top of its Transform tab. Video clips have the same switch.

| What | Where |
|---|---|
| a video clip or a composition clip | Transform tab, **Lock / Free** |
| a group of tracks | the repeat button in the group header, or **Free Run** in its menu: [Track groups](./Track-Groups.md#free-run) |

A free clip loops between its In and Out. It starts when it comes into the picture. The export ignores it and follows the timeline, so every export looks the same.

## Technical details

[Exact frames: inside](./Preview-Frame-Internals.md) · [Render loop](./Preview-Internals.md#render-loop)
