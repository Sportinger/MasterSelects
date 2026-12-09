# Keyframes

A keyframe pins a value to a moment. Set two of them with different values, and the editor moves the value from one to the other while the clip plays. That is how a title flies in, a picture fades out, the camera turns or an effect grows.

<figure class="docs-shot">

![The editor with a small picture of a dancer flying in over a harbour: in Properties the keyframe diamonds next to Zoom, Position and Rotation, on the timeline the expanded track with one row of keys per value and the opacity fade drawn on the clip](./assets/keyframes/keyframes-main.webp)

<figcaption>① The diamond next to a value: click it to set a key; it is white once the value has keys. ② The keys in the expanded track, one row per value; the arrow left of the track name opens it. ③ With the mouse over the clip, small diamonds on its bottom edge mark every moment that has keys. ④ The opacity keys draw their fade right on the clip.</figcaption>
</figure>

## Try it

1. Select a clip and open **Properties → Transform**.
2. Put the playhead at the start of the clip and click the **diamond** next to **Position** (its tooltip says *Add keyframe*). A key is set.
3. Move the playhead a second further and drag Position X to a new value. A second key appears by itself.
4. Play: the clip slides from one place to the other.
5. Right-click a key on the timeline and choose **Ease In-Out** for a softer start and stop.

## Where keyframes are

| Place | What you do there |
|---|---|
| the **diamond** next to a value in Properties | start keying a value; it turns white once the value has keys; right-click it to remove all its keys |
| small diamonds on the bottom edge of the clip, while the mouse is over it | see where keys are; drag one to move every key at that moment |
| the expanded track on the timeline (click the arrow left of the track name) | one row per animated value with its keys, and buttons to jump to the previous or next key and to set one |
| **Graph** mode (**G**) | the values as curves you can shape |

Almost every number can be keyed: position, scale, rotation, opacity, speed, effect settings, colour grades, masks, text, camera and lights.

## Set keys

- Click the **diamond** to set a key at the playhead. Once a value has keys, every change at a new time sets a new key.
- Drag across several diamonds to key them all at once.
- Already a key at the playhead? Changing the value updates that key instead of adding a second one.
- Right-click the diamond to stop animating the value: all its keys go, and the current value stays.

## Edit keys on the timeline

| To | Do |
|---|---|
| select a key | click it in its row; **Shift**+click adds more |
| move keys in time | drag them; **Shift** snaps to other keys of the clip |
| move all keys at one moment | drag the small diamond on the bottom edge of the clip |
| delete | select and press **Delete** |
| copy to another moment | **Ctrl+C**, move the playhead, **Ctrl+V** |
| change how the value moves | right-click a key: [Curves and easing](./Keyframes-Curves.md) |

Every step is one **Ctrl+Z**.

## Speed ramps

Key **Speed** like any other value. The clip slows down and speeds up smoothly between the keys, and negative values play it backwards. Speed stays at least 0.1 (or −0.1); a key of 0 is refused.

## Ideas

| Idea | How |
|---|---|
| **A title that flies in** | two keys on Position X, the first outside the picture, then **Ease Out** |
| **A soft fade** | two keys on Opacity, 100 % and 0 % |
| **A slow-motion moment** | Speed keys 1 → 0.3 → 1 |
| **A camera that circles** | rotation keys with **Continuous / Orbit**: [Curves and easing](./Keyframes-Curves.md#rotation-path) |
| **One curve for several settings** | a keyframe node: [Keyframe nodes](./Node-Keyframes.md) |

## Find your way

| I want to… | Page |
|---|---|
| shape the motion with curves, easing and handles | [Curves and easing](./Keyframes-Curves.md) |
| share one animation between settings | [Keyframe nodes](./Node-Keyframes.md) |
| move clips and work on the timeline | [Timeline](./Timeline.md) |
| look up the shortcuts | [Keyboard Shortcuts](./Keyboard-Shortcuts.md) |

**For developers:** [Keyframes internals](./Keyframes-Internals.md)
