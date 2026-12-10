# The Color workspace

A layout for grading: the picture large, the clips in a row, the controls and scopes below. Choose **Color** in the workspace bar at the bottom of the editor. First steps: [Color Correction](./Color-Correction.md).

<!-- picture pending: kind=editor-shot; shows=the whole Color workspace with the panel bar at the top, Preview, Color Nodes, the Clips strip, the Mini Timeline, Color Controls and Scopes; callouts=1 Clips, 2 Mini Timeline, 3 Color Nodes, 4 Color Controls, 5 Scopes; state=a project with five graded stage clips on two video tracks, Color workspace open, the third clip selected, Primaries chosen in Color Controls, Parade in Scopes; caption=1 — Clips: one tile per clip. 2 — Mini Timeline. 3 — Color Nodes. 4 — Color Controls. 5 — Scopes. -->

Everything here edits the same grade as the **Color** tab and the **Color** card in Properties. Switching between workspaces does not stop playback.

## The panel bar

The row of icons under the main toolbar opens and closes panels. The project name sits in the middle.

**Media** – the Media panel, left of the Preview.

**Clips** – the clip strip ([Clips](#clips)).

**Mini Timeline** – a small timeline below the clips.

**Color Nodes** – the colour graph of the selected clip ([The graph](./Color-Nodes.md#the-graph)).

**Properties: Effects** – the Properties panel, open on the Effects tab with the **Color** card.

**LUTs** and **Export** are greyed and cannot be used.

The Preview always stays open. Panels opened from the bar share the upper row with it.

## Clips

One tile per video clip of the composition, in timeline order, with its number, track, picture and file type. A graded clip shows its picture with the grade and a coloured number. Click a tile to select the clip and jump the playhead to its start.

Right-click a tile for its menu. It selects the clip without moving the playhead.

**Local Versions** – lists the clip's versions; choose one to show it, or **Create New Version**. When the clip follows a camera grade, the menu reads **Remote Versions** and lists the camera's versions ([Versions](./Color-Nodes.md#versions)).

**Delete Unused Versions** – keeps only the version shown.

**Markers** – adds a timeline marker at the playhead, in the colour you choose.

**Label Color** – the colour label of the clip's file. It changes every clip of that file.

**Copy Remote Grades to Local** and **Copy Local Grades to Remote** – copy the look between the camera grade and the clip's own grade.

**Use Local Grades** and **Use Remote Grades** – whether this clip uses its own grade or the grade of its camera ([One look for a whole camera](./Color-Nodes.md#one-look-for-a-whole-camera)).

**Display Color Nodes** opens the graph, **View Clip Details** the clip's properties, **Find in Media** shows its file in the Media panel. The proxy entry makes, remakes or retries the clip's [proxy](./Proxy-System.md). **Update All Thumbnails** renews the pictures of every file in the strip.

## Mini Timeline

The video tracks as thin bars, labelled V1, V2 and so on, with a time ruler but without clip names or pictures, so the whole edit fits in a few lines. Drag its playhead to move through the edit; click a bar to select its clip and jump to its start. It grows by one row for every video track, so no track is hidden.

## Color Controls

**Color Controls** – the wheels, exposure and curves of the selected clip, as in the Color tab: [Primaries, exposure and curves](./Color-Controls.md). Open it more than once to see, say, Primaries and Custom Curves side by side. In a narrow panel the wheels stack in two columns, then in one.

## Scopes

<!-- picture pending: kind=editor-shot; shows=the Scopes panel with Parade and, beside it, the Scope type list opened; callouts=1 Scope type, 2 Parade; state=Color workspace, a stage clip with warm highlights selected and paused, Scopes on Parade, the Scope type list open; caption=1 — Scope type. 2 — Parade: red, green and blue side by side. -->

Scopes measure the finished picture, with every grade and effect, so you can trust them more than your screen.

**Scope type** – the list in the panel's header:

- **Parade** shows red, green and blue side by side, from black at the bottom to white at the top (0 to 1023). Use it to balance colours: a neutral grey sits at the same height in all three.
- **Waveform** shows the brightness of every column of the picture. Nothing should press against the top or bottom unless you want it clipped.
- **Vectorscope** shows how strong and which colours are in the picture. Skin tones gather along one line.
- **Histogram** shows how many pixels have each brightness.

**RGB**, **R**, **G**, **B**, **Y** – for **Waveform** and **Histogram**: all channels, one channel or brightness only.

The **Scopes** button in Color Controls brings this panel to the front, the **Keyframes** button the **Keyframes** panel with the colour keyframes of the clip.

## Compare with a reference

To match one shot to another, keep a still of the good one beside the live picture.

<!-- picture pending: kind=editor-shot; shows=the Preview with a colour reference in Wipe mode: the reference on the left of the line, the live picture on the right, and the reference bar with Wipe, Side by side, the swap button, Hide and ×; callouts=1 Wipe, 2 Side by side, 3 ⇄, 4 Hide, 5 ×; state=two stage clips from different cameras, Set as Color Reference on the first, playhead in the second, Wipe chosen; caption=1 — Wipe: drag the line. 2 — Side by side. 3 — ⇄ swaps the sides. 4 — Hide. 5 — × removes the reference. -->

1. Right-click the shot you want to match on the timeline and choose **Set as Color Reference**. The editor keeps a still of it with all grades and effects: at the playhead when the playhead is inside the clip, otherwise from its middle.
2. Go to the shot you are grading. The Preview shows both.

**Wipe** – the reference left of a line, the live picture right. Drag the line, or move it with the arrow keys.

**Side by side** – the live picture in one half, the reference in the other.

**⇄** – swaps the sides.

**Hide** – shows the live picture alone; **Show** brings the reference back.

**×** – removes the reference.

## Limits

- The colour reference is not saved with the project; set it again after a reload.
- Scopes measure the live picture only, never the reference.
- Clips and Mini Timeline show video tracks only.

## Technical details

The panels of this workspace can also be added from the **Color** group of the **+** menu in any layout ([Layouts and panels](./UI-Layouts.md)). Internals: [Color grading internals](./Color-Internals.md).
