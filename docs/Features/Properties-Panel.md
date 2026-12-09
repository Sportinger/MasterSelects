[Back to The editor window](./UI-Panels.md)

# The Properties panel

Properties shows the settings of what you selected: a clip, a transition, an audio track or the master bus. Its tabs change with the kind of clip, and it remembers the tab you opened last.

<figure class="docs-shot">

![The Transform tab of a picture clip in two halves: tabs Transform, Color, Effects and Masks, the Transform section with Layer Mode 2D/3D, Zoom, Position, Rotation, Anchor Point and Flip, then the Composite and Cropping sections](./assets/ui-panels/properties-transform.webp)

<figcaption>① The tabs for this kind of clip. ② The 2D | 3D switch. ③ The diamond in a section header keys every value of the section; each row has its own. ④ Click a section header to fold it. ⑤ The reset arrow in a header resets the whole section.</figcaption>
</figure>

## Tabs for each kind of clip

| Selected | Tabs |
|---|---|
| video or picture | Transform, Color, Effects, Masks, Analysis, Tracking |
| audio clip | Effects, Audio Edits, Analysis |
| text | Text, Transform, Color, Effects, Masks, Tracking |
| 3D text | 3D Text, Transform, Color, Effects, Masks |
| Lottie or Rive animation | Lottie/Rive, Transform, Color, Effects, Masks, Tracking |
| camera | Transform |
| Gaussian splat | Transform, Color, Gaussian, Effects, Masks, Analysis |
| 3D Effector | Transform, Effector, Effects, Masks, Analysis |
| audio track | Controls, Effects, Sends |
| master bus | Controls, Effects |
| transition | its own tab with type, duration and placement |

A small number on a tab shows how many effects, masks or analysis results it holds. When the tabs do not fit, arrows at the sides scroll them.

## The Transform tab

It is built from sections you can fold:

| Section | Holds |
|---|---|
| **Source** | video clips: the media file of the clip; drop another file on it to replace it |
| **Transform** | Position, Zoom, Rotation, Flip and Fit, and the **2D \| 3D** switch |
| **Composite** | opacity and blend mode |
| **Speed Change** | video clips: the playing speed, also backwards |
| **Cropping** | left, right, top, bottom and softness |

Every row has a **diamond** for [keyframes](./Keyframes.md) (tooltip *Add keyframe*) and a reset button. The buttons in a section header key or reset the whole section at once.

- Drag a number left or right to change it, or double-click to type.
- Right-click a value to set it back to its default.
- Right-click the *name* of a value to connect it to a MIDI knob or to [Live Notes](./Live-Notes.md).

## Special cases

- **Solid:** a colour bar above the tabs, and **Size** for the pixel size of the solid.
- **Camera:** **Navigation** for orbit or FPS flying, then **Lens** and **Clipping Planes**: [Camera and lights](./3D-Camera-Lights.md).
- **Analysis:** transcript, faces, scenes and loudness of the clip in one place: [AI chat](./AI-Integration.md).
- **Audio track or master:** click a track header or the master in the Audio Mixer: [Audio](./Audio.md).

## Technical details

[Properties Panel](./UI-Panels-Internals.md#properties-panel) · [Resolve-style Transform Inspector](./UI-Panels-Internals.md#resolve-style-transform-inspector) · [Camera Transform Controls](./UI-Panels-Internals.md#camera-transform-controls) · [Solid Clip Behavior](./UI-Panels-Internals.md#solid-clip-behavior) · [Tab Behavior](./UI-Panels-Internals.md#tab-behavior)
