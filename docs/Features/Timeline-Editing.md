[Back to Timeline](./Timeline.md)

# Select, move and copy clips

The everyday moves: pick clips, shift them, copy them, and keep picture and sound together.

<figure class="docs-shot docs-clip">
<video src="./assets/timeline/edit-loop.mp4" poster="./assets/timeline/edit-loop.webp" width="1280" height="336" autoplay muted loop playsinline preload="none" aria-label="A pointer drags the edge of a clip to shorten it, then moves the next clip up to it"></video>
<figcaption>Drag an edge to trim, drag the middle to move.</figcaption>
</figure>

## Select

| I want to… | Do this |
|---|---|
| select a clip with its sound | click it |
| add or remove one clip, without its partner | **Shift**+click |
| select several | drag a frame from an empty spot |
| select nothing | click an empty spot |

A second click keeps a clip selected. To change that, switch on **Edit → Settings... → General → Timeline → Deselect selected clips on repeat click**.

After a page reload, your composition and your selection come back.

## Move

Drag a clip. On a touch screen, start moving your finger right away: a finger held still opens the context menu instead.

- **Sound stays in sync:** linked sound moves along. To move a clip alone, hold **Alt** and drag.
- **Another track:** drag the clip up or down and left or right at the same time; it lands wherever you let go. With snapping on, its old time position catches it like a clip edge, so it is easy to move it straight up or down.
- **Several clips** keep their distance, also when you drag them to other tracks.
- **Snapping** is off at first. Hold **Shift** to snap while you drag, or switch it on with the magnet. **Alt** turns it off for a moment.
- **Onto another clip:** the dragged clip overwrites the part it covers. Its own sound stays on its track when there is room; otherwise it moves to a free audio track.

## Trim

Drag the left or right edge. A video or sound clip ends where its file ends. Texts, pictures, colours and other clips without an end can be as long as you like.

Both edges stop at the next clip. A move or trim that would put two clips on top of each other is not applied: the editor shows **Not applied** and names both clips.

With a finger, touch the edge: about 10 px into the clip it trims, further in it moves the clip. On very short clips each edge keeps a third of the clip and the middle third moves it. Where the finger really touches decides: a finger next to the track divider or the yellow fade handle still moves or trims the clip (on the yellow fade handle itself the finger drags the fade). Move the finger promptly: one held almost still for about half a second opens the context menu instead, and the drag stops.

On low tracks, such as in Audio Focus, the edge always trims. The yellow fade handle then sits a little inside the clip and shows a ramp cursor; fades can also be set in the clip menu and the inspector.

More ways to trim: [Timeline tools](./Timeline-Tools.md).

## Copy, paste, delete

| Keys | What happens |
|---|---|
| **Ctrl+C**, **Ctrl+V** | copy and paste clips, with their sound |
| **Delete** | removes the clip and leaves a gap |
| **Ctrl+Z** | undoes the last step |

Selected keyframes go first: while some are selected, these keys copy and delete them, not the clip. Copied keyframes land on the selected clip.

To paste at a certain spot, right-click an empty place on a track and choose Paste.

New clips never cover what is already there. When a pasted copy, a new layer or a clip added by the assistant has no room on its track, it keeps its time and goes to the next free track: pictures to the next one up, sound to the next free sound track. If there is none, a new track is made. The same happens when sync by sound or a finished download would put a clip onto its neighbour.

## Right-click menus

**On a clip:** split, copy, label colour, freeze, loop, warp, reverse, link and unlink, sync by sound, subcomposition, export the current frame.

**On an empty spot:** **Paste**, **Add Layer**, three ways to **Erase Space** between clips, and **Fit Comp to Window**. A new layer starts right after the clip before it.

Drag with the right button to scrub instead.

## Technical details

[How timeline edits run](./Timeline-Edit-Internals.md) · [Keyboard shortcuts](./Keyboard-Shortcuts.md)
