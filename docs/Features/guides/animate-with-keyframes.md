# Animate with keyframes

You let a picture fade in and slide into place, then make the movement soft.

## 1. Set the first key

Select a clip on the timeline and open **Properties** → **Transform**. Put the playhead at the start of the clip.

Drag **Opacity** to 0 %, then click the **diamond** next to it. Its tooltip says **Add keyframe**. The diamond turns white: Opacity now has a key.

<!-- picture pending: kind=editor-shot; shows=the Transform tab with Opacity at 0 % and its white diamond, the playhead at the clip start; callouts=1 Opacity, 2 diamond; state=a photo of a dancer on V1 over a dark background, selected, Properties → Transform, one Opacity key at 0 %; caption=1 — Opacity at 0 %. 2 — The diamond: white once the value has keys. -->

## 2. Set the second key

Move the playhead one second further and drag **Opacity** to 100 %. A second key appears by itself: once a value has keys, every change at a new time sets one.

Press **Space**. The picture fades in.

<!-- picture pending: kind=doc-clip-loop; shows=the dancer picture fading in from black over one second, the Opacity value counting up small in a corner; callouts=; state=same clip, Opacity keys 0 % at 0 s and 100 % at 1 s; caption=Two keys on Opacity: the picture fades in. -->

## 3. Let it slide in

Go back to the start of the clip. Click the X value of **Position** and type a value that puts the picture outside the frame on the left, for a 1920 px wide film about `-1920`. X counts pixels from the centre. Click the **diamond** next to **Position**; its tooltip says **Add position keyframes**, and it keys X and Y together. Move the playhead to one second and set X back to `0`.

<!-- picture pending: kind=doc-clip-loop; shows=the dancer picture sliding in from the left while it fades in, stopping hard in the middle; callouts=; state=same clip, Position keys at 0 s (outside left) and 1 s (centre), Opacity keys as before; caption=Position keys: the picture slides in, at an even pace. -->

## 4. Find the keys on the timeline

Click the arrow left of the track name. The track opens and shows one row per animated value, such as **Opacity**, **Pos X** and **Pos Y**, with its keys. Rows show for the selected clip. Drag a key left or right to change its timing.

<!-- picture pending: kind=editor-shot; shows=the expanded track with the rows Opacity, Pos X and Pos Y and their keys, one key selected; callouts=1 Opacity, 2 Pos X; state=same clip, track V1 expanded, the second Pos X key selected; caption=1 — The Opacity row with its two keys. 2 — The Pos X row. -->

## 5. Make it soft

Right-click the first key in the **Pos X** row and choose **Ease Out**. The picture now slows down before it stops, instead of halting hard.

<!-- picture pending: kind=editor-shot; shows=the right-click menu of a Position key with Linear, Ease In, Ease Out, Ease In-Out and Motion Curves, Ease Out under the pointer; callouts=1 Ease Out; state=same clip, track expanded, the first Position key right-clicked; caption=1 — Ease Out: the value arrives slowly. -->

## 6. Shape the curve

Press **G** for **Graph** mode. Click **Position X** in the list on the left, select a key and drag its handles to bend the curve. Press **G** again to go back.

<!-- picture pending: kind=editor-shot; shows=Graph mode with the Position X curve active, a selected key with its two cyan handles; callouts=1 Graph, 2 Position X; state=same clip, Graph mode on, the second Position X key selected; caption=1 — Graph mode. 2 — The active curve; drag the handles of a selected key to bend it. -->

## Change it

| I want to… | Do this |
|---|---|
| move the fade later | select both keys in the **Opacity** row (**Shift**+click) and drag them |
| remove all keys of a value | right-click its **diamond** |
| copy a key to another moment | select it, **Ctrl+C**, move the playhead, **Ctrl+V** |
| start and stop softly | right-click the key and choose **Ease In-Out** |
| undo a step | **Ctrl+Z** |

**Go deeper:** [Keyframes](../Keyframes.md) · [Curves and easing](../Keyframes-Curves.md) · [Keyframe nodes](../Node-Keyframes.md)
