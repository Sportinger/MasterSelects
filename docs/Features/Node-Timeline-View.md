[Back to Nodes](./Node-Workspace.md)

# The timeline as a graph

Choose **Timeline** in the list at the top left of the Nodes tab. You see the whole composition: media on the left, tracks in the middle, the finished picture and sound on the right.

<figure class="docs-shot">

![The Timeline view with one open clip: media, two track strips, the nodes of the clip and the output.](./assets/nodes/timeline-view.webp)

<figcaption>1 — Media: the files you use. 2 — Track strip: the clips of a track in time order. 3 — Open clip: its nodes. 4 — Composition Output: the result.</figcaption>
</figure>

## Read it

- Each **strip** is a track. Clips that play at the same time stand above each other, and their width is their length.
- Below a strip, every clip has a **lane**: one row with its source, the part it uses, its speed, its effects and where it sits.
- A **transition** is a row between its two clips.
- Small signs mark speed, reverse, freeze, loop, warp, rules, linked sound and nested compositions.

## Open a clip

| Do this | Result |
|---|---|
| click a row | selects the clip |
| click a clip in the timeline | opens its lane and shows it |
| click a segment in a strip | opens its lane, the view stays (Shift opens one more) |
| double-click a row, or click its arrow | keeps the lane open |

An open lane shows the real nodes of the clip between **Slice** and **Target**. You edit them as usual. The path at the top, for example **Main Comp › harbor.mp4**, takes you back.

Select a row or the Slice node to change In, Out, Speed, Reverse, Freeze, Loop, Warp and the place on the timeline. Linked sound follows.

**Open composition** in the inspector opens a nested composition. **Open body** opens a transition.

## Good to know

- Moving a card never changes the timing of a clip. **Arrange** puts everything back on the time axis.
- Right-click the empty canvas for composition actions. Inside an open clip, the menu adds nodes to that clip and shows its name.
- The arrow on a strip closes all its lanes. Double-click a Media card to see its parts.
- With very many clips in a strip, use the keyboard: Left and Right, Home, End, Page Up and Page Down browse, Enter selects.
- The timing of a clip inside a transition can only be read here, not changed.

## Technical details

[How the composition graph is built](./Node-Timeline-Internals.md)
