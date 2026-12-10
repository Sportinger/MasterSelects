# Color grading with wheels and scopes

You give a flat stage shot clean blacks, bright faces and a warm tone, check it on the scopes and match the next shot to it.

## 1. Open the Color workspace

Choose **Color** in the workspace bar at the bottom of the editor. The picture is large at the top with **Color Nodes** beside it; **Clips**, **Mini Timeline**, **Color Controls** and **Scopes** sit below.

<!-- picture pending: kind=editor-shot; shows=the Color workspace with a stage shot in the Preview, the clip strip, the Mini Timeline, Color Controls on Primaries and the Scopes panel on Waveform; callouts=1 Color, 2 Clips, 3 Color Controls, 4 Scopes; state=a three-shot rehearsal edit, Color workspace, first clip selected, no grade yet; caption=1 — Color in the workspace bar. 2 — Clips: one tile per shot. 3 — Color Controls. 4 — Scopes. -->

## 2. Pick a shot and read it

Click the first tile in **Clips**. The playhead jumps to that shot. In **Scopes**, choose **Waveform**: bottom is black, top is white. A flat shot sits in the middle and touches neither.

<!-- picture pending: kind=editor-shot; shows=the Waveform of the flat ungraded shot, its trace bunched between a quarter and three quarters of the height; callouts=1 Waveform; state=same project, first clip selected, Scopes on Waveform, RGB; caption=1 — Waveform: the ungraded shot uses only the middle. -->

## 3. Set black and white

In **Color Controls**, on **Primaries**, drag the ring of the **Lift** wheel down until the darkest parts touch the bottom of the Waveform. Lift moves all tones, so the picture gets darker. Then drag the ring of the **Gain** wheel up until the brightest parts sit just under the top.

<!-- picture pending: kind=compare; shows=left the flat shot with its Waveform, right the same shot after Lift and Gain with a Waveform that spans nearly the full height; callouts=; state=same project, first clip, Lift about −0.2, Gain about 1.8, set by the Waveform; caption=Before and after Lift and Gain: the picture spans black to white. -->

## 4. Warm it up

Drag **Temp** to about 15. Switch **Scopes** to **Parade**: a white wall or a grey floor should sit at the same height in red, green and blue; warmth lifts red a little above blue.

<!-- picture pending: kind=editor-shot; shows=the Primaries panel with Temp at 15 next to the Parade, red slightly higher than blue; callouts=1 Temp, 2 Parade; state=same project, first clip graded with Lift and Gain as in step 3, Temp 15; caption=1 — Temp: warmer or cooler. 2 — Parade: red, green and blue side by side. -->

## 5. Match the next shot

The Color workspace has no full timeline, so switch back to your editing workspace for a moment: right-click the graded shot on the timeline and choose **Set as Color Reference**. Return to **Color** and click the next tile in **Clips**. In **Wipe** mode the Preview shows the reference left of a line and the live shot right of it. Drag the line, or choose **Side by side**, and grade until both halves look alike.

<!-- picture pending: kind=editor-shot; shows=the Preview in Wipe mode, the graded first shot on the left, the ungraded second shot on the right, the wipe line in the middle; callouts=1 Wipe, 2 Side by side; state=same project, reference set from clip 1, clip 2 selected; caption=1 — Wipe: reference and live picture, split by a line. 2 — Side by side. -->

## Change it

| I want to… | Do this |
|---|---|
| give the same look to other shots | right-click the graded shot, **Effects → Copy Color**; select the others, **Effects → Paste Color** |
| grade every shot of one file at once | in **Properties** → **Color**, switch on **All clips of this file** (**Whole camera** in a multicam edit); it shows when two or more clips use the file |
| compare with the ungraded picture | switch off the **Color** card in the **Effects** tab |
| correct only a face | add a correction with an ellipse **Window** in the **Color** card |
| bend the tones freely | **Custom Curves** in Color Controls |
| animate the grade | the diamonds next to the values, see the **Keyframes** panel |

**Go deeper:** [Color Correction](../Color-Correction.md) · [Primaries, exposure and curves](../Color-Controls.md) · [Nodes, versions and windows](../Color-Nodes.md) · [The Color workspace](../Color-Workspace.md)
