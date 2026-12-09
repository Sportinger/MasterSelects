[Back to Nodes](./Node-Workspace.md)

# Keyframe nodes

Keyframes show up in the graph too: as a small curve on the card they belong to, or as a node of their own that several settings share. How to set keyframes in the timeline: [Keyframes](./Keyframes.md).

<figure class="docs-shot">

![A clip graph with a Keyframes node and the open animation inspector.](./assets/nodes/keyframes-node.webp)

<figcaption>1 — Keyframes node: shows the curve and the value at the playhead. 2 — Inspector: every key with time, value and easing.</figcaption>
</figure>

## Edit a curve on its card

A card with animation has an area called **Animation · N curves**. The line in it follows the playhead.

1. Click the area. The inspector opens.
2. Choose a curve and change its keys.
3. **Back to parameters** returns to the normal settings.

A closed group shows the area for the cards inside it.

## Share one curve

Example: a title fades in while the blur goes away, both from the same curve.

1. Click **+ Keyframes** at the top.
2. Choose the first setting under **Add channel**. If it already has keyframes, the node takes them over. If not, it starts with one key at the playhead.
3. Choose the second setting under **Link parameter**. Its old keyframes are replaced; the button says so.
4. If the two settings have different ranges, turn on **Scale + offset**.

Change a key in either timeline lane and both follow.

**Extract as keyframe node** turns an existing curve into such a node. Its cables show while it, or a card it drives, is selected.

## Options

**Show timeline keys** jumps to the keys in the timeline. Each key has a time, a value and an easing or **Hold**. For Bezier handles, use the Graph mode of the timeline.

One node can hold several channels that have nothing to do with each other.

Unplug a setting or delete the node, and the animation stays as normal keyframes.

## Limits

- Speed always has its own channel.
- On/off settings use Hold keys and cannot share a curve with numbers.
- Times count from the start of the clip. Flock simulation settings count in source time.
- Face Cables simulation settings need a new bake before playback and export show the change.

## Technical details

[How keyframe nodes are stored](./Node-Sources-Internals.md#keyframe-nodes)
