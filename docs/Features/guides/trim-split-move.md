# Trim, split and move clips

Shorten shots, cut them in two, move them around and take parts out, with the mouse or the keys.

Try it interactively: **Info → Tutorials → Workspace Tour**, its third part, Timeline Basics.

## 1. Trim an edge

<!-- picture pending: kind=doc-clip-operation; shows=the pointer drags the left edge of a clip to the right, then the right edge to the left; callouts=1 Left edge, 2 Right edge; state=Video 1 with one 10 s clip and its sound, Select tool; caption=1 — Left edge: where the shot starts. 2 — Right edge: where it ends. -->

Drag the **Left edge** of a clip to where the shot gets interesting, the **Right edge** to where it should end. Its sound follows. A video stops at the end of its file; a picture or a title can be as long as you like.

## 2. Split at the playhead

<!-- picture pending: kind=doc-clip-operation; shows=the playhead is placed in a clip, Shift+C is pressed, the clip falls into two; callouts=1 Playhead, 2 Cut; state=one clip under the playhead, clip selected; caption=1 — Playhead: where the cut goes. 2 — Cut: two clips, picture and sound. -->

Put the **Playhead** where you want to cut and press **Shift+C**. The selected clip becomes two at that **Cut**, picture and sound together. With nothing selected, or when the selected clip is not under the playhead, every clip under the playhead is cut.

To cut where you click instead, press **C** for the Blade, then click the clip. **Esc** goes back to selecting.

## 3. Move a clip

<!-- picture pending: kind=doc-clip-operation; shows=the pointer drags a clip to the right with Shift held and it snaps to the end of its neighbour; callouts=1 Snapping, 2 Neighbour; state=two clips with a gap, Snapping off, Shift held while dragging, magnet button visible; caption=1 — Snapping: the magnet. 2 — Neighbour: the clip snaps to its edge. -->

Drag the middle of a clip. Hold **Shift** while you drag, and it snaps to the edge of its **Neighbour**. The magnet button **Snapping** in the timeline toolbar keeps snapping on. Hold **Alt** while you drag to move the picture without its sound; **Alt** also turns snapping off.

## 4. Take a part out

<!-- picture pending: kind=editor-shot; shows=the right-click menu of a clip with Split at Playhead (Shift+C), Ripple Delete and Delete Gap at Clip Start; callouts=1 Ripple Delete, 2 Delete Gap at Clip Start; state=a split clip, its middle part selected; caption=1 — Ripple Delete: removes the clip and closes the gap. 2 — Delete Gap at Clip Start: closes the gap before it. -->

Click the part you do not want and press **Delete**: it goes, and a gap stays. Right-click it and choose **Ripple Delete** instead, and the clips after it move left. To close a gap that is already there, right-click the clip after it and choose **Delete Gap at Clip Start**, or right-click the gap itself and choose **Erase Space Between Clips**.

## 5. Trim to the playhead

<!-- picture pending: kind=editor-shot; shows=the open Cut tool list beside the ruler with Trim Start to Playhead, Trim End to Playhead and their ripple versions; callouts=1 Trim Start to Playhead, 2 Trim End to Playhead; state=a clip selected, playhead inside it, Cut list held open; caption=1 — Trim Start to Playhead: cuts off everything before. 2 — Trim End to Playhead: cuts off everything after. -->

Select a clip and put the playhead inside it. Hold the Cut button beside the ruler and choose **Trim Start to Playhead** or **Trim End to Playhead**. The ripple versions close the gap as well. These have no key at first; give them one under **Edit → Settings... → Shortcuts**.

Made a mistake? **Ctrl+Z**; **Ctrl+Shift+Z** brings it back.

## I want to…

| I want to… | Do this |
|---|---|
| shorten a clip and close the gap | the **Ripple Trim** tool: [Timeline tools](../Timeline-Tools.md#trim-change-where-a-clip-starts-or-ends) |
| move the cut between two clips | the **Rolling Edit** tool |
| show another moment of the shot | the **Slip** tool |
| move several clips | drag a frame around them, then drag one |
| cut every track at once | **Split All Tracks at Playhead** in the Cut list |
| trim only the sound | **Shift**-click it first, then drag its edge |

**Go deeper:** [Select, move and copy clips](../Timeline-Editing.md) · [Timeline tools](../Timeline-Tools.md) · [Keyboard shortcuts](../Keyboard-Shortcuts.md)
