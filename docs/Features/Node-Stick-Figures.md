[Back to Nodes](./Node-Workspace.md)

# Stick figures and nodes

Make a figure walk, throw a ball or punch another figure, with nodes and ready-made actions. The look and the poses of the figure are on the page of the [Stick Figure effect](./effects/stick-figure.md).

<figure class="docs-shot docs-clip">
<video src="./assets/effects/clips/stick-figure.mp4" poster="./assets/effects/clips/stick-figure.webp" width="960" height="540" autoplay muted loop playsinline preload="none" aria-label="A white stick figure walks a few steps, crouches, jumps, lands and throws a punch"></video>
<figcaption>Walk, Jump and Punch from the Actions lane, without a keyframe.</figcaption>
</figure>

## Start with a walk

1. Right-click an empty spot on a video track and choose **Add Layer → Blank Clip**. It is transparent, so only the figure shows.
2. Put the **Stick Figure** effect on it.
3. Click **Walk** under Motion. A Gait Cycle node appears, wired to every joint.

<figure class="docs-shot">

![A Gait Cycle card sends ten cables to the joints of a Stick Figure, which is in mid-step in the preview.](./assets/nodes/walk-graph.webp)

<figcaption>1 — Gait Cycle: works out every joint of a step. 2 — Stick Figure: draws the pose.</figcaption>
</figure>

## Three ways to move a figure

| Way | Good for | What wins |
|---|---|---|
| Poses with keyframes | exact acting | the base |
| Actions | walks, jumps, fights | blend over the keyframes |
| Nodes | endless walks, reaching, throwing | win over both |

**Key pose** in the Pose library sets a key on every joint at the playhead; two keyed poses blend over time. **Save pose** keeps your own poses, for you, in this browser.

## The rig nodes

They are under **+ Control**. **Quick connect** in the inspector plugs a node into its usual targets.

### Gait Cycle

Walk, Run or Idle as one angle per joint. **Cycles per second** sets the pace, **Stride** (0 to 3) how far arms and legs swing, **Lean** tips the body, **Phase** moves the start. Extra outputs: **Bounce** in pixels and **Foot L/R down**.

### Limb IK

Bends one leg or arm so that the foot or hand reaches a point. **Target X/Y** are pixels from the hip or the shoulder. **Bend: Natural** keeps knees forward and elbows back. The figure must be on the same clip.

### Attach to Joint

Makes a clip ride on a hand, a foot or another joint of any figure in the composition.

1. Put the node on the clip that should follow, for example a ball.
2. Choose the figure and the joint.
3. Set **Grab** (when it takes hold) and **Blend** (how softly).
4. Set **Release**: a time, or the figure's next Throw. The clip then flies on with the speed of the hand, turns by **Spin** and bounces on the floor.

Before Grab the clip stays at its **Rest** values. The figure's layer has to fill the frame, as Blank and Solid clips do. A figure cannot follow itself.

### Ballistic

A throw on its own, see [Controls that drive settings](./Node-Parameter-Sources.md#ballistic). Connect it to **Lift** for a free jump.

## Actions

The **Actions** lane on the effect card holds Idle, Walk, Run, Jump, Punch, Kick, Duck, Hit React, Throw, Grab, Land and Fall.

1. Choose an action and click **At playhead**.
2. Drag the block along the lane, or move it with the arrow keys.
3. Set **Start**, **Duration** and **Strength**.

Actions that overlap blend into each other. Walking actions carry the figure forward, and it stays there. Fall keeps the figure lying until the next action.

**Aim at** lets a Punch, Kick, Grab or Throw go to a joint of another figure.

The orange tick in a block is its **contact**: the hit, the release or the landing. Use it:

| I want… | Use |
|---|---|
| a flash or shake on the hit | **Contact Trigger**, it follows when you move the action |
| markers on the timeline | **Markers** |
| a sound on every hit | **Sounds**, adds a MIDI track with a synth |
| to find mistakes | **Check choreography**, click a time to jump there |

Check choreography finds feet below the ground, hits that miss by more than 30 px, joints that turn faster than 2250° per second, actions that overlap too much and bodies that pass through each other.

## Ground, jumps and direction

- **Plant lowest point** keeps the lowest point of the figure on the ground, so a step makes the body bounce. **Keep above ground** only stops it from sinking.
- **Lift** moves the whole figure up (negative numbers) or down after that, so jumps work with Plant.
- **Facing** mirrors the figure around its hips. Pelvis X stays where it is on the screen.
- Angles are degrees. Positive values lean the spine and head forward and swing arms and legs forward; knees and elbows bend.
- **Head** is filled or a ring. Thick lines make the ring grow outwards, at most to 1.5 times the head radius.

## Limits

- Lengths and positions are pixels of a 1080 px tall frame and scale with the resolution. They stay within ±100 000; the inspector says when a value is cut off, when Scale 0 leaves no figure, and when the figure is outside its layer.
- Aiming needs the other figure's clip in the open timeline. Everything else about actions also works in nested compositions, transitions and the export.
- Actions added before 22 October 2026 keep their travel in pixels. Newer ones travel in proportion to the legs and the Scale of the figure.

## Technical details

`createRig` and `listRigs` are the agent tools; `listRigs` reports the `travel` of each action, and a stored action with `bodyScaled` scales with the figure. Node types: `rig.gait-cycle`, `rig.limb-ik`, `rig.attach`, `rig.contact-trigger`, `control.ballistic`. Limb IK reads the lengths and lean of the figure as they render. More: [Parameter sources](./Node-Sources-Internals.md).
