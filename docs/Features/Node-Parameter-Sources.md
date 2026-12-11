[Back to Nodes](./Node-Workspace.md)

# Controls that drive settings

A control node sends a number to a setting and moves it for you: an Oscillator swings it, a marker kicks it, noise makes it wander. New here? [Build your first node graph](./guides/first-node-graph.md) uses one.

<figure class="docs-shot">

![A setting can get its value from three places: a fixed number, keyframes or a node.](./assets/nodes/sources.svg)

<figcaption>Every setting takes its value from one place. A connected node wins over keyframes and the fixed number.</figcaption>
</figure>

## Connect a control

1. Choose a node under **+ Control**.
2. Click the small **+** on the card you want to drive and pick the setting.
3. Drag from **Value** to the new socket.

You can also select the control and pick the setting under **Connect to** in its inspector. Or click the small source icon beside a setting in Properties and choose **New Oscillator**, **New Value** or **New Keyframes** there.

A driven setting shows its live value and is locked. Its own number and keyframes stay saved: unplug the cable and they are back.

## What you can drive

| Where | Settings |
|---|---|
| Clip Transform | Position X, Y, Z; Anchor X, Y; Scale, Scale X, Y; Rotation X, Y, Z; Opacity |
| Color | the numbers of Corrector and Wheels |
| Hue Shift | Shift |
| Gaussian Blur | Radius |
| Weave | Reveal, Weave Speed, Irregularity |
| Slit Scan | Delay, Map mix, Noise strength |
| Stick Figure | every number |

Other effects have no such inputs from the start. A Value node that you expose inside an effect can be driven too. All other settings can use [keyframes](./Node-Keyframes.md).

## Which control for what

| I want… | Use |
|---|---|
| an even swing | Oscillator |
| a natural wobble | Smooth Noise |
| a hit at a marker | Marker Trigger, then Envelope |
| a hit when a figure lands or punches | Contact Trigger, then Envelope |
| the loudness of a sound | Audio Envelope |
| a thrown or bouncing object | Ballistic |
| an arm that reaches a point | Two-Bone IK or Limb IK |
| to change the range of a number | Remap |

One control can drive many settings. Put a Remap in front of each one, because every setting needs its own range.

## The controls

### Value, Time and Keyframes

**Value** is one fixed number. **Time** counts seconds, either of the clip or of the timeline. **Keyframes** reads a saved curve; mix it with an Oscillator through Add or Multiply.

### Oscillator

Swings around **Offset** by **Amplitude**. **Frequency** is swings per second: 0 to 10, 1 by default. **Phase** moves the start, from 0 to 1.

It runs on clip time: move the clip and the swing moves along; cut the clip and it goes on without a jump. Changing the speed of the clip does not change it. Connect a Time node set to **Timeline time** to follow the timeline instead.

### Smooth Noise

A soft random movement. **Frequency** goes from 0 to 30, 2 by default. **Seed** gives another movement, **Detail** (1 to 4) adds finer shakes.

### Envelope

Turns "seconds since something happened" into a bump: it rises over **Attack**, stays for **Hold** and falls over **Decay** (0.3 s by default). Connect a trigger to **age**. Without a cable it runs once from the start of the clip.

### Marker Trigger

Reads the markers of the timeline, all of them or only those with a certain label.

| Output | Gives |
|---|---|
| Seconds since marker | −1 before the first one |
| Seconds until next marker | −1 after the last one |
| Markers passed | a count |
| Progress to next marker | from one marker to the next |

**Contact Trigger** does the same for the hits and landings of a [stick figure](./Node-Stick-Figures.md#actions).

### Audio Envelope

Turns the loudness of an audio clip into a number from 0 to 1. **Silence level** (−60 dB) becomes 0, **Full level** (0 dB) becomes 1. **Level** chooses RMS, Momentary or Short-term loudness. Choose the clip under **Audio source**; its loudness is analyzed once on its own and saved with the project. It follows the trim and speed of the clip, but not its volume or audio effects. If the analysis fails, the node says why; **Analyze loudness** tries again.

### Ballistic

A throw without keyframes: start point, speed at **Launch**, gravity, and a floor with **Bounce** and **Slide**. Connect X and Y to the position of a clip.

### Two-Bone IK

Bends two connected parts so that the end reaches a target. Outputs: **Upper angle**, **Lower angle** (measured from the upper part), **Joint X/Y**, **End X/Y** and **Reach**. **Bend** picks the side of the elbow. A target too far away stretches the arm towards it.

The angles fit clips that are parented to each other. With X scale 1 they use the stored transform units; set X scale to the width of the composition divided by its height to get angles in square pixels.

### Add, Multiply, Clamp and Remap

**Remap** turns one range into another, by default −1..1 into 0..1. **Clamp** stops a number at two limits.

## Keep keyframes, switch them off

The source icon beside a setting also offers **Fixed (keep keys)**: the keyframes rest and the fixed number counts. Switch back and they work again. **Reset** only resets the fixed number, not the keyframes. A driven setting cannot be reset.

**Go to source** under a driven setting jumps to the node that moves it.

## Limits

- Controls work inside one clip. A cable to another clip is not possible; markers, audio clips and figures are chosen in the inspector instead.
- **Audio Envelope** does not analyze files over 1 GB on its own; press **Analyze loudness**.
- A blur radius cannot go below 0. It is measured in pixels of a 1080p frame.
- Quality settings cannot be driven.
- If a control fails, a driven effect setting reports the error and stops the export. A driven Transform setting keeps its keyframes instead; its node button turns red and names the error.
- Clips made by transitions keep their keyframes, and dragging in the preview does not override a driven value.

## Technical details

[How controls are evaluated and saved](./Node-Sources-Internals.md)
