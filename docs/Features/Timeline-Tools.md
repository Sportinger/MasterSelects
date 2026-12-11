[Back to Timeline](./Timeline.md)

# Timeline tools

Tools for cutting, trimming, filling gaps and replacing shots without dragging every clip by hand. New here? Start with [Your first edit](./guides/your-first-edit.md).

The tools sit in five buttons beside the ruler: **Selection**, **Cut**, **Trim**, **Place** and **Navigate**. A click picks the tool you used last in that group. Hold the button, slide to another tool and let go to switch. A right-click keeps the list open.

## Trim: change where a clip starts or ends

<figure class="docs-shot">

![Six trim tools, each with the clips A, B and C before and after: Normal Edge Trim, Ripple Trim, Rolling Edit, Slip, Slide and Rate Stretch.](./assets/timeline/tools-trim.svg)

<figcaption>What each trim tool does to B and its neighbours.</figcaption>
</figure>

| I want to… | Tool |
|---|---|
| shorten a clip and keep the rest where it is | **Normal Edge Trim** |
| shorten a clip and close the gap | **Ripple Trim** |
| move the cut between two clips | **Rolling Edit** |
| show another moment of the shot, in the same place | **Slip** |
| move a clip between its neighbours | **Slide** |
| make a clip longer by slowing it down | **Rate Stretch** |

Drag the clip edge, or the middle of the clip for Slip and Slide. **T** steps through the trim tools. Linked sound follows. To trim only one of the two, **Shift**-click it first. With Slip and Slide, hold **Alt**.

**To the playhead:** Trim Start, Trim End and their ripple versions, in the Cut list, trim the selected clips up to the playhead.

**Several clips at once:** select them and drag one edge. Only clips whose edge lies at the same spot follow.

## Cut: split and remove

| I want to… | Do this |
|---|---|
| cut a clip where I click | **C**, then click the clip. **Escape** ends it. |
| cut at the playhead | **Shift+C** |
| cut every track | **Blade All Tracks**, or **Split All Tracks at Playhead** |
| join MIDI clips again | **Glue**; Alt-click joins all that follow |

<figure class="docs-shot">

![Delete, Ripple Delete, Lift Range and Extract Range, each with the clips before and after.](./assets/timeline/tools-remove.svg)

<figcaption>Delete and Lift Range leave a gap. Ripple Delete and Extract Range close it.</figcaption>
</figure>

**Lift and Extract** need a range: choose **Range Selection** and drag across the tracks first.

**Close gaps:** right-click the empty space. You can close that one gap, all gaps on this layer from there on, or all gaps. The playhead moves along with the clips.

## Place: put a new shot in

These commands use the clip you chose in the Media panel or opened in the Source Monitor. Its In and Out marks decide which part you get. Hover a command to see where the clip would land.

<figure class="docs-shot">

![Insert, Overwrite, Fit to Fill and Append at End, each with the clips before and after.](./assets/timeline/tools-place.svg)

<figcaption>The gold clip is the new one.</figcaption>
</figure>

| Command | What it does |
|---|---|
| **Insert** | makes room at the playhead |
| **Overwrite** | covers what is there, from the playhead on |
| **Replace** | swaps the selected clip |
| **Fit to Fill** | changes the speed so the shot fills the range |
| **Append at End** | adds it after the last clip |
| **Place on Top** | uses a free video track above, or makes one |
| **Ripple Overwrite** | overwrites the range and moves the rest along |

**Choose the track:** click a track header to aim at it, click it again to let go.

**Position / Overwrite Move** is a mode: clips you drop stay exactly where you drop them and cover what is below.

## Select and navigate

| Tool | Use it to |
|---|---|
| **Select / Move** (V) | do the everyday work |
| **Track Select Forward / Backward** | select everything on a track after or before the click |
| **Track Select Forward All Tracks** | the same on every track, for example to make room |
| **Hand / Pan** (H) | drag the view |
| **Zoom** (Z) | zoom in; with Alt or Shift, zoom out |
| **Marker**, **In Point**, **Out Point** | mark a moment |
| **Pen / Keyframe** | add a keyframe on an open lane without changing the curve |
| **MIDI Pencil** | draw MIDI clips on a MIDI track |

**A** steps through the selection tools. You can give every tool its own key under **Edit → Settings... → Shortcuts**.

## Limits

- Locked tracks stay as they are.
- During an export you can choose tools, but not change clips.

## Technical details

[How timeline edits run](./Timeline-Edit-Internals.md) · [Keyboard shortcuts](./Keyboard-Shortcuts.md)
