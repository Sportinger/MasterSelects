[Back to Timeline](./Timeline.md)

# Compositions and transitions

Put several layers into one clip, and blend from one clip to the next.

<figure class="docs-shot">

![The clip Title in the main composition opens into its three layers Text, Shape and Background.](./assets/timeline/nested.svg)

<figcaption>One clip outside, three layers inside.</figcaption>
</figure>

## Make one clip out of many

1. Select the clips.
2. Right-click and choose **Create Subcomposition**.
3. Double-click the new clip to go inside.

Use it for a title you need again, or to put one effect over several layers. What you change inside shows everywhere the composition is used. Compositions can sit inside each other, up to 8 deep.

You can also drag a composition from the Media panel onto a track.

## Let it run on its own

Switch **Lock** to **Free** at the top of the Transform tab. The clip, a video or a composition, gets its own clock. It loops even while the timeline is paused: good for backgrounds in a live show. An export uses the normal timeline time. More: [Free Run](./Preview-Playback.md#let-it-run-on-its-own).

## Transitions

1. Open the **Transitions** panel: click **+** in the tab bar of any panel and look under **Editing**.
2. Drag a transition onto the cut between two clips.
3. Drag its edges to change the length, or its middle to move it.

Choose its variant, direction or colour in Properties.

A transition needs a bit of film beyond the cut. Where there is none, the first or last frame is held. The timeline marks that part red.

Double-click a transition to open and change it as a composition. More: [Dissolve](./Transitions-Dissolve.md) · [Transition compositions](./Transition-Compositions.md)

## Technical details

[Nested compositions and transitions](./Timeline-Edit-Internals.md#nested-compositions)
