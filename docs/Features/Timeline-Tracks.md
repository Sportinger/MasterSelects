[Back to Timeline](./Timeline.md)

# Tracks

Tracks are the layers of your film. Video tracks stack: the upper one covers the lower one. Audio tracks play together.

<figure class="docs-shot">

![Four track headers: Titles and Video 1 with three buttons, Sound and Music with more.](./assets/timeline/track-header.webp)

<figcaption>① Name. ② Solo. ③ Hide. ④ Lock. Audio tracks have more buttons and a pan slider.</figcaption>
</figure>

## The header

| Button | What it does |
|---|---|
| eye (video) | hides the track |
| **M** (audio) | mutes it |
| **S** | solo: shows or plays only the tracks with solo on |
| lock | protects the track from every change |
| arrow | opens its [keyframe lanes](#keyframe-lanes) |

Double-click the name to rename the track. Solo works on several tracks at once, and the others go dim. Audio and MIDI tracks share one solo; video has its own.

## Add, move and delete

- **Add:** right-click a header and choose **+ Add Video Track**, **+ Add Audio Track**, **+ Add MIDI Track** or **+ Add Score Track**.
- **Move:** hold the header until it dims, then drag it up or down. Or drag the **⋮** grip at once. The clips come along.
- **Delete:** in the same menu. It tells you how many clips go with it. The last track of a kind stays.
- **Duplicate Track** makes a new empty track of the same kind.
- **Tidy up:** put tracks into [track groups](./Track-Groups.md) with **Ctrl+G**.

## Height

| I want to… | Do this |
|---|---|
| resize one track | drag its lower border, or Shift + wheel over the header |
| resize all video or all audio tracks | Alt + wheel over a header. Audio tracks resize below the divider and keep it in place. |
| do it by touch | drag up or down on the headers with one finger |

**View → Audio Focus** makes the audio tracks big and the video tracks small. **Video Focus** does the opposite.

## Colours

- **Track:** right-click the header, then **Track Color**.
- **Clip:** right-click the clip, then **Label Color**. It wins over the track colour. **None** removes it.

**One grade for many scenes:** give adjustment layers on the same track the same label colour. They now share their grade and their effects: change one and all change. Keyframes stay separate.

## Keyframe lanes

Open a track to see a lane for every animated setting of the selected clip. Double-click a lane to see its curve. **Shift** + wheel makes the curves taller. Sound levels show in dB.

More: [Keyframes](./Keyframes.md).

## Let one clip follow another

With the **pick whip** you tie a clip or a track to another one. The child takes on the parent's position, rotation and scale. Opacity stays its own. Nothing jumps when you tie or untie it.

## Technical details

[How the timeline draws](./Timeline-Internals.md) · [Parenting](./Timeline-Edit-Internals.md#pick-whip-parenting)
