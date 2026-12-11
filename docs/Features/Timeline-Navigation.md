[Back to Timeline](./Timeline.md)

# Play, zoom and mark

Find your way around the timeline, and leave signs for later.

<figure class="docs-shot">

![The ruler with two orange flags, a blue marker and the playhead. Outside the flags the timeline is darker.](./assets/timeline/ruler.webp)

<figcaption>① In point. ② Marker. ③ Playhead. ④ Out point.</figcaption>
</figure>

## Play

| Key | What it does |
|---|---|
| **Space** | play or pause |
| **J**, **K**, **L** | backward, pause, forward |
| **←**, **→** | one frame back or on |
| **I**, **O**, **X** | set In, set Out, clear both |
| **Shift+L** | loop on or off |

**Stop** goes back to the In point, or to the start. Drag in the ruler to scrub; at the edge the view moves along.

## Zoom and scroll

| I want to… | Do this |
|---|---|
| zoom | **Alt** or **Ctrl** + wheel, or pinch |
| go left or right | **Shift** + wheel |
| see everything | right-click an empty spot, **Fit Comp to Window** |
| do both with one bar | drag the bar below the tracks or its ends |

The zoom follows the pointer. **Edit → Settings... → General → Timeline → Zoom Anchor** makes it follow the playhead.

## Markers

**M** sets a marker at the playhead. Right-click it to jump or play from there.

- **Stop Marker:** right-click the marker and choose **Enable Stop Marker**. Playback pauses when it gets there. Good for shows.
- **MIDI:** switch on **Edit → Settings... → MIDI → Enable MIDI**, then tie a key of your controller to a marker: jump, play from there, or jump and stop.

Running a show with markers: [Cues](./Cues.md).

## Rulers

The **Rulers** list shows Time, Timecode, Frames, Bars + Beats and Tempo, in any combination. More: [Timeline rulers](./Timeline-Rulers.md).

## A smaller toolbar

Click the small sidebar button next to **Proxy** for the **compact timeline**. Rulers, metronome, view, Slot Grid, zoom and recording move into a panel behind the small handle at the far right of the composition tabs. **Use classic toolbar** in that panel brings the old one back.

Play and the time display then sit below the [Preview](./Preview.md).

## When it gets heavy

- **Proxy** plays lighter copies of your videos: [Proxies](./Proxy-System.md).
- **Bake a part:** choose **View → Video Focus**, hold **Ctrl** and drag in the ruler, then bake. That stretch plays as one finished video. After a reload the mark is still there, but you bake again. Ctrl and drag inside a clip marks only that clip.
- Missing files show a tint and a border on their clips.

**Slot Grid** (**Ctrl+Shift** + wheel) turns the timeline into a grid for live shows: [Slot Grid](./Slot-Grid.md).

## Technical details

[How the timeline draws](./Timeline-Internals.md) · [Keyboard shortcuts](./Keyboard-Shortcuts.md)
